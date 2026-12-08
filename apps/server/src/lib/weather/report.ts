import { and, eq } from 'drizzle-orm';
import { getSetting, schema, setSetting, type DB } from '../../db/index.js';
import type { Collection, Frame } from '../../db/schema.js';
import { hubLang } from '../../i18n.js';
import { cleanLook, renderWeatherReport, type ReportLook } from '../../imaging/weatherReport.js';
import { generationDue, prune, targetSize } from '../ai/generate.js';
import { addItems } from '../collections.js';
import type { Ctx } from '../context.js';
import { storeError } from '../errors.js';
import { saveLocalUpload } from '../images.js';
import { frameLocation, hubLocation, parsePlace, type Place } from '../location.js';
import { recordServiceError } from '../servicelog.js';
import { fetchForecast, weatherConfig, WeatherError } from './index.js';

/**
 * Weather report collections: a picture of the forecast for the Canvas's place (else the hub's),
 * made shortly before the Canvas changes so it is as fresh as it can be. Pictures of earlier
 * reports are dropped, but the one on a Canvas stays until it has been replaced.
 */

/** How many pictures to keep: the newest few are enough, an old forecast is worth nothing. */
export const REPORT_KEEP = 4;

/** A collection's settings: what the picture shows and how it looks, and a place of its own when it has one. */
export interface WeatherReportConfig extends ReportLook {
  location: Place | null;
}

export function reportConfig(c: Pick<Collection, 'config'>): WeatherReportConfig {
  return cleanReportConfig(c.config);
}

/** Settings from anywhere (a request, a stored collection), with anything missing or odd replaced by the default. */
export function cleanReportConfig(raw: unknown): WeatherReportConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { ...cleanLook(o), location: o.location ? parsePlace(o.location) : null };
}

/**
 * Settings > Photo sources > Weather report: what a new weather report starts with. A collection keeps
 * its own copy, so changing these never changes a report that already exists.
 */
export function reportDefaults(db: DB): WeatherReportConfig {
  try {
    return cleanReportConfig(JSON.parse(getSetting(db, 'weatherReport.defaults') ?? '{}'));
  } catch {
    return cleanReportConfig({});
  }
}

export function saveReportDefaults(db: DB, raw: unknown): WeatherReportConfig {
  const cfg = cleanReportConfig(raw);
  setSetting(db, 'weatherReport.defaults', JSON.stringify(cfg));
  return cfg;
}

/**
 * The picture for a collection with the given settings (the saved ones, or those being edited).
 * The place is the collection's own, else that of the first Canvas showing it, else the hub's.
 * `cap` limits the longest side, for previews.
 */
export async function buildReport(ctx: Ctx, c: Pick<Collection, 'id'> | null, cfg: WeatherReportConfig, cap = 4000): Promise<Buffer> {
  // A report not made yet (a preview while creating one) has no Canvas: the hub's place and a tall picture.
  const frame = c ? framesOf(ctx.db, c.id)[0] : undefined;
  const place = cfg.location ?? (c ? frameLocation(ctx.db, frame) : hubLocation(ctx.db));
  if (!place) throw new WeatherError('There is no location for the weather report (Settings > Location)', { key: 'weather_no_location' });
  const forecast = await fetchForecast(place, weatherConfig(ctx.db));
  // The Canvas's own panel size, so nothing gets cropped or stretched afterwards.
  const { width, height } = targetSize(frame, cap);
  return renderWeatherReport(forecast, { width, height, place: place.name, lang: hubLang(ctx.db), look: cfg });
}

const running = new Set<number>();
export const isReporting = (collectionId: number) => running.has(collectionId);

function framesOf(db: DB, collectionId: number): Frame[] {
  return db
    .select({ frame: schema.frames })
    .from(schema.assignments)
    .innerJoin(schema.frames, eq(schema.frames.id, schema.assignments.frameId))
    .where(eq(schema.assignments.collectionId, collectionId))
    .all()
    .map((r) => r.frame);
}

/** Make one new picture for a weather report collection. Never throws: a failure is stored on the collection. */
export async function generateReport(ctx: Ctx, collectionId: number): Promise<boolean> {
  if (running.has(collectionId)) return false;
  running.add(collectionId);
  try {
    const c = ctx.db.select().from(schema.collections).where(eq(schema.collections.id, collectionId)).get();
    if (!c || c.type !== 'weather') return false;
    const buf = await buildReport(ctx, c, reportConfig(c));
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const img = await saveLocalUpload(ctx.db, buf, `weather-${c.id}-${stamp}.png`);
    addItems(ctx.db, c.id, [img.id]);
    ctx.db.update(schema.collections).set({ lastSync: Date.now(), syncError: null }).where(eq(schema.collections.id, c.id)).run();
    await prune(ctx.db, c.id, REPORT_KEEP);
    ctx.log.info({ collection: c.id, image: img.id }, 'weather report made');
    return true;
  } catch (err) {
    ctx.log.warn({ err, collection: collectionId }, 'weather report failed');
    ctx.db.update(schema.collections).set({ syncError: storeError(err) }).where(eq(schema.collections.id, collectionId)).run();
    recordServiceError(ctx.db, err, { action: 'collection_sync', collectionId, service: 'weather' });
    return false;
  } finally {
    running.delete(collectionId);
  }
}

const failedAt = new Map<number, number>();

/** Called every minute by the scheduler: make the report for each collection whose Canvas changes soon. */
export async function pregenerateReports(ctx: Ctx, now = Date.now()) {
  const cols: Collection[] = ctx.db.select().from(schema.collections).where(eq(schema.collections.type, 'weather')).all();
  for (const c of cols) {
    const nexts = ctx.db
      .select({ n: schema.assignments.nextChange })
      .from(schema.assignments)
      .where(and(eq(schema.assignments.collectionId, c.id), eq(schema.assignments.enabled, true)))
      .all()
      .map((r) => r.n);
    if (!generationDue(nexts, c.lastSync, failedAt.get(c.id) ?? null, now)) continue;
    if (await generateReport(ctx, c.id)) failedAt.delete(c.id);
    else failedAt.set(c.id, now);
  }
}
