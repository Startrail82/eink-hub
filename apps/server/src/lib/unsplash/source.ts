import { and, eq, like } from 'drizzle-orm';
import { schema, type DB } from '../../db/index.js';
import type { Collection } from '../../db/schema.js';
import { hubLang } from '../../i18n.js';
import { framesOf } from '../ai/generate.js';
import { addItems, prune, refreshCount } from '../collections.js';
import { HttpError, type Ctx } from '../context.js';
import { ServiceError, storeError } from '../errors.js';
import { saveLocalUpload } from '../images.js';
import { recordServiceError } from '../servicelog.js';
import { memoriesDay } from '../sources/immich.js';
import type { Source } from '../sources/index.js';
import { collectionId, downloadPhoto, MAX_BATCH, plateText, randomPhotos, refOf, topicId, trackDownload, type UnsplashMode, type UnsplashOrientation, type UnsplashRef } from './client.js';
import { unsplashKey } from './settings.js';

export const unsplashModes = ['topic', 'collection', 'search'] as const satisfies readonly UnsplashMode[];
export const unsplashOrientations = ['any', 'landscape', 'portrait'] as const;
export type UnsplashOrientationChoice = (typeof unsplashOrientations)[number];

/** An Unsplash collection's settings, kept in its config. */
export interface UnsplashCollectionConfig {
  mode: UnsplashMode;
  /** The topic (slug, id or address), the collection (id or address) or the search words. */
  value: string;
  /** `any`: no filter. */
  orientation: UnsplashOrientationChoice;
  /** How many photos to ask for each day (one request whatever the number). */
  batch: number;
  /** How many photos to keep, newest first; 0 keeps them all. */
  keep: number;
}

export const UNSPLASH_BATCH_DEFAULT = 10;
export const UNSPLASH_KEEP_DEFAULT = 30;
/** Longest side asked of Unsplash when no Canvas shows the collection yet. */
const DEFAULT_SIDE = 1600;
/** No bigger than this: enough for any panel, and a few hundred KB a photo. */
const MAX_SIDE = 3200;
/**
 * After a failed sync, wait this long before trying again on a Canvas's turn: a demo key gets 50
 * requests an hour, and a Canvas picking every few minutes would spend them on failures.
 */
export const RETRY_MS = 3600_000;

const failedAt = new Map<number, number>();
/**
 * Topic and collection ids already looked up, by `mode:ref`: a sync then costs one request less
 * (a demo key gets 50 an hour, and each new photo costs one more to count its download).
 */
const resolved = new Map<string, UnsplashRef>();

/** The id `/photos/random` takes for a topic or a collection, looked up once; search words as they are. */
async function idFor(key: string, mode: UnsplashMode, ref: string): Promise<UnsplashRef> {
  if (mode === 'search') return { id: ref };
  const k = `${mode}:${ref}`;
  let r = resolved.get(k);
  if (!r) {
    r = mode === 'topic' ? await topicId(key, ref) : await collectionId(key, ref);
    resolved.set(k, r);
  }
  return r;
}

const isInt = (v: unknown, min: number, max = Infinity) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

export function unsplashConfig(c: Pick<Collection, 'config'>): UnsplashCollectionConfig {
  const cfg = (c.config ?? {}) as Partial<UnsplashCollectionConfig>;
  return {
    mode: unsplashModes.includes(cfg.mode as UnsplashMode) ? (cfg.mode as UnsplashMode) : 'search',
    value: typeof cfg.value === 'string' ? cfg.value.trim() : '',
    orientation: unsplashOrientations.includes(cfg.orientation as UnsplashOrientationChoice) ? (cfg.orientation as UnsplashOrientationChoice) : 'any',
    batch: isInt(cfg.batch, 1, MAX_BATCH) ? (cfg.batch as number) : UNSPLASH_BATCH_DEFAULT,
    keep: isInt(cfg.keep, 0) ? (cfg.keep as number) : UNSPLASH_KEEP_DEFAULT,
  };
}

/** Settings that could never work: an unknown mode, a topic or collection not named, numbers out of range. */
export function checkUnsplashConfig(config: Record<string, unknown>) {
  const { mode, value, orientation, batch, keep } = config;
  const bad =
    (mode !== undefined && !unsplashModes.includes(mode as UnsplashMode)) ||
    (value !== undefined && typeof value !== 'string') ||
    // Search words may be left empty (any photo); a topic or a collection must be named.
    ((mode === 'topic' || mode === 'collection') && !(typeof value === 'string' && refOf(mode, value).ref)) ||
    (orientation !== undefined && !unsplashOrientations.includes(orientation as UnsplashOrientationChoice)) ||
    (batch !== undefined && !isInt(batch, 1, MAX_BATCH)) ||
    (keep !== undefined && !isInt(keep, 0));
  if (bad) throw new HttpError(400, 'unsplash_config_invalid');
}

/** The file name a photo is stored under; it also tells which photos a collection already has. */
const fileName = (id: string) => `unsplash-${id}.jpg`;

/** The Unsplash ids of the photos the collection holds. */
export function photosIn(db: DB, collectionId: number): Set<string> {
  const rows = db
    .select({ name: schema.images.originalName })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(and(eq(schema.collectionItems.collectionId, collectionId), like(schema.images.originalName, 'unsplash-%')))
    .all();
  return new Set(rows.map((r) => /^unsplash-(.+)\.jpg$/.exec(r.name ?? '')?.[1]).filter((id): id is string => !!id));
}

/** The orientation to ask for, and the longest side (from the Canvases showing the collection). */
function shapeFor(db: DB, c: Collection, cfg: UnsplashCollectionConfig): { orientation?: UnsplashOrientation; side: number } {
  const frames = framesOf(db, c.id);
  const orientation = cfg.orientation === 'any' ? undefined : cfg.orientation;
  const longest = Math.max(0, ...frames.map((f) => Math.max(f.width, f.height)));
  return { orientation, side: Math.min(MAX_SIDE, longest || DEFAULT_SIDE) };
}

/**
 * Fill an Unsplash collection: one request for a batch of random photos, the ones not held yet
 * downloaded with their photographer's credit, and the oldest dropped beyond `keep`.
 */
export async function refreshUnsplash(ctx: Ctx, c: Collection, now = new Date()) {
  try {
    const key = unsplashKey(ctx.db);
    if (!key) throw new ServiceError('unsplash', 'No Unsplash Access Key', { key: 'unsplash_no_key' });
    const cfg = unsplashConfig(c);
    const { mode, ref } = refOf(cfg.mode, cfg.value);
    const { id, total } = await idFor(key, mode, ref);
    const { orientation, side } = shapeFor(ctx.db, c, cfg);
    const photos = await randomPhotos(key, { mode, ref: id, name: ref, total, orientation, count: cfg.batch });
    const have = photosIn(ctx.db, c.id);
    const lang = hubLang(ctx.db);
    const added: number[] = [];
    for (const p of photos) {
      if (have.has(p.id)) continue;
      have.add(p.id);
      const buf = await downloadPhoto(p, side);
      // The API gives no date of taking and the copy has no EXIF, so the picture stays undated.
      const img = await saveLocalUpload(ctx.db, buf, fileName(p.id), plateText(p, lang));
      addItems(ctx.db, c.id, [img.id]);
      added.push(img.id);
      // A download not counted does not keep the photo out.
      await trackDownload(key, p).catch((err) => ctx.log.warn({ err, photo: p.id }, 'Unsplash download not counted'));
    }
    ctx.log.info({ collection: c.id, added: added.length, offered: photos.length }, 'Unsplash photos added');
    await prune(ctx.db, c.id, cfg.keep);
    failedAt.delete(c.id);
    ctx.db.update(schema.collections).set({ lastSync: now.getTime(), syncError: null }).where(eq(schema.collections.id, c.id)).run();
  } catch (err) {
    failedAt.set(c.id, now.getTime());
    ctx.log.warn({ err, collection: c.id }, 'Unsplash sync failed');
    ctx.db.update(schema.collections).set({ syncError: storeError(err) }).where(eq(schema.collections.id, c.id)).run();
    recordServiceError(ctx.db, err, { action: 'collection_sync', collectionId: c.id, service: 'unsplash' });
  }
  refreshCount(ctx.db, c.id);
}

/** A new batch each day here; after a failure, not before RETRY_MS. */
export function unsplashIsDue(c: Collection, now: Date): boolean {
  const failed = failedAt.get(c.id);
  if (failed !== undefined && now.getTime() - failed < RETRY_MS) return false;
  if (!c.lastSync) return true;
  return memoriesDay(new Date(c.lastSync)) !== memoriesDay(now);
}

/** Photos from Unsplash: a topic, a collection or a search, a new batch each day, with the photographer's credit. */
export const unsplashSource: Source = {
  id: 'unsplash',
  group: 'web',
  configured: (db) => !!unsplashKey(db),
  fill: {
    types: ['unsplash'],
    checkConfig: (config) => checkUnsplashConfig(config),
    refresh: (ctx, c) => refreshUnsplash(ctx, c),
    isDue: unsplashIsDue,
    forget: (_db, collectionId) => void failedAt.delete(collectionId),
  },
};
