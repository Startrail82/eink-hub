import { and, eq } from 'drizzle-orm';
import { schema } from '../../db/index.js';
import type { Collection, Frame } from '../../db/schema.js';
import { hubLang } from '../../i18n.js';
import { cleanLook, renderWeatherReport, type ReportLook } from '../../imaging/weatherReport.js';
import { framesOf, pregenerateType, prune, targetSize } from '../ai/generate.js';
import { addItems } from '../collections.js';
import { assignmentOptions } from '../display.js';
import type { Ctx } from '../context.js';
import { storeError } from '../errors.js';
import { saveLocalUpload } from '../images.js';
import { frameLocation, hubLocation, parsePlace, type Place } from '../location.js';
import { recordServiceError } from '../servicelog.js';
import { fetchForecast, weatherConfig, WeatherError, weatherUnit } from './index.js';

/**
 * Weather report collections: a picture of the forecast for the Canvas's place (else the hub's),
 * made shortly before the Canvas changes so it is as fresh as it can be. Pictures of earlier
 * reports are dropped, but the one on a Canvas stays until it has been replaced.
 */

/** How many pictures a report keeps unless it says otherwise: the newest few are enough, an old forecast is worth little. */
export const REPORT_KEEP = 4;

/** A collection's settings: what the picture shows and how it looks, and a place of its own when it has one. */
export interface WeatherReportConfig extends ReportLook {
  location: Place | null;
  /** How many pictures the collection keeps, 0 for all; the one on a Canvas stays until it is replaced. */
  keep: number;
  /** Upright or on its side, in the panel size of the Canvas; `null` (reports made before this setting) takes the Canvas's. */
  orientation: 'portrait' | 'landscape' | null;
}

export function reportConfig(c: Pick<Collection, 'config'>): WeatherReportConfig {
  return cleanReportConfig(c.config);
}

/** Settings from anywhere (a request, a stored collection), with anything missing or odd replaced by the default. */
export function cleanReportConfig(raw: unknown): WeatherReportConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const keep = Number(o.keep);
  return {
    ...cleanLook(o),
    location: o.location ? parsePlace(o.location) : null,
    keep: Number.isInteger(keep) && keep >= 0 ? keep : REPORT_KEEP,
    orientation: o.orientation === 'portrait' || o.orientation === 'landscape' ? o.orientation : null,
  };
}


/**
 * The picture for a collection with the given settings (the saved ones, or those being edited).
 * The place is the collection's own, else that of the first Canvas showing it, else the hub's.
 * `cap` limits the longest side, for previews; `orientation` turns the picture, to preview it upright or on its side.
 */
export async function buildReport(
  ctx: Ctx,
  c: Pick<Collection, 'id'> | null,
  cfg: WeatherReportConfig,
  cap = 4000,
  orientation?: 'portrait' | 'landscape',
  forFrame?: Frame,
): Promise<Buffer> {
  // A report not made yet (a preview while creating one) has no Canvas: the hub's place and a tall picture.
  const frame = forFrame ?? (c ? framesOf(ctx.db, c.id)[0] : undefined);
  const place = cfg.location ?? (c ? frameLocation(ctx.db, frame) : hubLocation(ctx.db));
  if (!place) throw new WeatherError('There is no location for the weather report (Settings > Location)', { key: 'weather_no_location' });
  const forecast = await fetchForecast(place, weatherConfig(ctx.db));
  // The Canvas's own panel size, so nothing gets cropped or stretched afterwards.
  const size = targetSize(frame, cap);
  const turn = orientation && (orientation === 'landscape') !== size.width > size.height;
  const { width, height } = turn ? { width: size.height, height: size.width } : size;
  return renderWeatherReport(forecast, { width, height, place: place.name, lang: hubLang(ctx.db), look: cfg, unit: weatherUnit(ctx.db) });
}

const running = new Set<number>();
export const isReporting = (collectionId: number) => running.has(collectionId);

/** Make one new picture for a weather report collection. Never throws: a failure is stored on the collection. */
export async function generateReport(ctx: Ctx, collectionId: number): Promise<boolean> {
  return (await makeReport(ctx, collectionId)) !== null;
}

/** Make one new picture, for `frame`'s panel when given (else the first Canvas showing it); its image id, or null. */
async function makeReport(ctx: Ctx, collectionId: number, frame?: Frame): Promise<number | null> {
  if (running.has(collectionId)) return null;
  running.add(collectionId);
  try {
    const c = ctx.db.select().from(schema.collections).where(eq(schema.collections.id, collectionId)).get();
    if (!c || c.type !== 'weather') return null;
    const cfg = reportConfig(c);
    const buf = await buildReport(ctx, c, cfg, undefined, cfg.orientation ?? undefined, frame);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const img = await saveLocalUpload(ctx.db, buf, `weather-${c.id}-${stamp}.png`, { takenAt: Date.now() });
    addItems(ctx.db, c.id, [img.id]);
    ctx.db.update(schema.collections).set({ lastSync: Date.now(), syncError: null }).where(eq(schema.collections.id, c.id)).run();
    await prune(ctx.db, c.id, cfg.keep);
    ctx.log.info({ collection: c.id, image: img.id }, 'weather report made');
    return img.id;
  } catch (err) {
    ctx.log.warn({ err, collection: collectionId }, 'weather report failed');
    ctx.db.update(schema.collections).set({ syncError: storeError(err) }).where(eq(schema.collections.id, collectionId)).run();
    recordServiceError(ctx.db, err, { action: 'collection_sync', collectionId, service: 'weather' });
    return null;
  } finally {
    running.delete(collectionId);
  }
}

const failedAt = new Map<number, number>();

/** Called every minute by the scheduler: make the report for each collection whose Canvas changes soon. */
export const pregenerateReports = (ctx: Ctx, now = Date.now()) => pregenerateType(ctx, 'weather', now, failedAt, (c) => c.lastSync, (id) => generateReport(ctx, id));

const resizing = new Set<number>();

/**
 * A Canvas showing a weather report changed size (a browser window going full screen, a size set
 * by hand): make the report again for the new panel and queue it, so it is not shown cropped or
 * with bands until the next change. A report is cheap to make, unlike an AI picture, which stays
 * as it is. In the background; never throws.
 */
export function remakeForResize(ctx: Ctx, frameId: number): void {
  if (resizing.has(frameId)) return;
  const frameRow = () => ctx.db.select().from(schema.frames).where(eq(schema.frames.id, frameId)).get();
  const frame = frameRow();
  // A photo sent by hand waits to be shown: leave it be.
  if (!frame?.currentImageId || frame.pendingImageId) return;
  const shown = ctx.db
    .select({ id: schema.collections.id })
    .from(schema.collectionItems)
    .innerJoin(schema.collections, eq(schema.collections.id, schema.collectionItems.collectionId))
    .innerJoin(schema.assignments, and(eq(schema.assignments.collectionId, schema.collections.id), eq(schema.assignments.frameId, frameId)))
    .where(and(eq(schema.collectionItems.imageId, frame.currentImageId), eq(schema.collections.type, 'weather')))
    .get();
  if (!shown) return;
  resizing.add(frameId);
  const shape = (f: Frame) => `${f.width}x${f.height}:${f.orientation}`;
  (async () => {
    // A window dragged to a new size reports several sizes in a row: make it again until it settles.
    let f: Frame = frame;
    for (let i = 0; i < 3; i++) {
      const id = await makeReport(ctx, shown.id, f);
      if (id === null) return;
      const now = frameRow();
      if (!now || now.pendingImageId) return;
      if (shape(now) !== shape(f)) {
        f = now;
        continue;
      }
      const a = ctx.db.select().from(schema.assignments).where(and(eq(schema.assignments.frameId, frameId), eq(schema.assignments.collectionId, shown.id))).get();
      ctx.db.update(schema.frames).set({ pendingImageId: id, pendingOpts: assignmentOptions(ctx.db, a) }).where(eq(schema.frames.id, frameId)).run();
      ctx.log.info({ frame: frameId, image: id }, 'weather report made again for a new Canvas size');
      return;
    }
  })()
    .catch((err) => ctx.log.warn({ err, frame: frameId }, 'weather report remake failed'))
    .finally(() => resizing.delete(frameId));
}
