import crypto from 'node:crypto';
import path from 'node:path';
import { and, eq, like } from 'drizzle-orm';
import { schema, type DB } from '../../db/index.js';
import type { Collection, Image } from '../../db/schema.js';
import { addItems, dropItems, refreshCount } from '../collections.js';
import { HttpError, type Ctx } from '../context.js';
import { storeError } from '../errors.js';
import { deleteImage, saveLocalUpload } from '../images.js';
import { recordServiceError } from '../servicelog.js';
import type { Source } from '../sources/index.js';
import { downloadPhoto, fetchAlbum, isShareUrl, type AlbumPhoto } from './client.js';

/** A Google Photos collection's settings, kept in its config. */
export interface GPhotosCollectionConfig {
  /** The link of a shared album ("anyone with the link"). */
  url: string;
  /** Only the album's wide or upright photos; `all` takes them all. A square photo is neither. */
  orientation: GPhotosOrientation;
}

export const gphotosOrientations = ['all', 'landscape', 'portrait'] as const;
export type GPhotosOrientation = (typeof gphotosOrientations)[number];

/** How often to look at the album again for photos added or taken out. */
export const SYNC_EVERY_MS = 6 * 3600_000;
/** How long to wait before trying an album again after a failed sync. */
export const RETRY_MS = 30 * 60_000;
/** Photos downloaded at the same time. */
const PARALLEL = 3;

export function gphotosConfig(c: Pick<Collection, 'config'>): GPhotosCollectionConfig {
  const cfg = (c.config ?? {}) as Partial<GPhotosCollectionConfig>;
  return {
    url: typeof cfg.url === 'string' ? cfg.url.trim() : '',
    orientation: gphotosOrientations.includes(cfg.orientation as GPhotosOrientation) ? (cfg.orientation as GPhotosOrientation) : 'all',
  };
}

/** Settings that could never work: no link, a link that is not a shared album's, or an unknown orientation. */
export function checkGPhotosConfig(config: Record<string, unknown>) {
  if (typeof config.url !== 'string' || !isShareUrl(config.url)) throw new HttpError(400, 'gphotos_config_invalid');
  if (config.orientation !== undefined && !gphotosOrientations.includes(config.orientation as GPhotosOrientation)) throw new HttpError(400, 'gphotos_config_invalid');
}

/** Whether a photo of this size is one the collection takes; one of unknown size might be. */
export function fits(size: { width?: number | null; height?: number | null }, orientation: GPhotosOrientation): boolean {
  if (orientation === 'all' || !size.width || !size.height) return true;
  return orientation === 'landscape' ? size.width > size.height : size.height > size.width;
}

/**
 * The name a photo of the album is stored under, without its extension: it tells which photos of the
 * album a collection already holds (the photo's address on Google is too long for a file name).
 */
export const photoKey = (photoPath: string) => `gphotos-${crypto.createHash('sha1').update(photoPath).digest('hex').slice(0, 16)}`;

/** The album's photos the collection holds, by `photoKey`. */
export function photosIn(db: DB, collectionId: number): Map<string, Image> {
  const rows = db
    .select({ img: schema.images })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(and(eq(schema.collectionItems.collectionId, collectionId), like(schema.images.originalName, 'gphotos-%')))
    .all();
  return new Map(rows.map(({ img }) => [path.parse(img.originalName ?? '').name, img]));
}

/**
 * Bring one photo of the album into the hub, with the date Google gives for it. The original keeps its
 * place; one the hub cannot read (HEIC) comes as a JPEG copy instead. None for a video.
 */
async function savePhoto(db: DB, photo: AlbumPhoto): Promise<Image | undefined> {
  const key = photoKey(photo.path);
  // The date Google shows for it; else the photo's own, else none.
  const info = { takenAt: photo.takenAt ?? null };
  const original = await downloadPhoto(photo.path);
  if (!original) return undefined;
  try {
    return await saveLocalUpload(db, original.buf, `${key}${original.ext}`, info);
  } catch (err) {
    if (!(err instanceof HttpError) || err.statusCode !== 415) throw err;
  }
  const copy = await downloadPhoto(photo.path, true);
  return copy && saveLocalUpload(db, copy.buf, `${key}.jpg`, info);
}

const busy = new Set<number>();
/** When each album's last sync failed, so the scheduler does not try it again at once. */
const failedAt = new Map<number, number>();
/**
 * Photos downloaded and then found to have the other orientation (the page did not say their size),
 * by collection, as `orientation:key`: not downloaded again on every sync while the hub runs.
 */
const unfit = new Map<number, Set<string>>();

const exists = (db: DB, id: number) => !!db.select({ id: schema.collections.id }).from(schema.collections).where(eq(schema.collections.id, id)).get();

/** Delete pictures just downloaded that no collection holds (the collection was deleted meanwhile, or they do not fit). */
async function discard(db: DB, images: Image[]) {
  for (const img of images) {
    if (!db.select().from(schema.collectionItems).where(eq(schema.collectionItems.imageId, img.id)).get()) await deleteImage(db, img);
  }
}

/**
 * Keep a Google Photos collection in step with its shared album: download the photos it does not hold
 * yet, in the album's order, and take out the ones no longer in the album or of the other orientation.
 * A photo that fails is tried again on the next sync; the others are kept. Stops when the collection is
 * deleted meanwhile.
 */
export async function refreshGPhotos(ctx: Ctx, c: Collection, now = Date.now()) {
  if (busy.has(c.id)) return;
  busy.add(c.id);
  try {
    const { url, orientation } = gphotosConfig(c);
    const skip = unfit.get(c.id) ?? new Set<string>();
    unfit.set(c.id, skip);
    const skipped = (p: AlbumPhoto) => skip.has(`${orientation}:${photoKey(p.path)}`);
    const album = (await fetchAlbum(url)).filter((p) => fits(p, orientation) && !skipped(p));
    const have = photosIn(ctx.db, c.id);
    const wanted = new Set(album.map((p) => photoKey(p.path)));
    await dropItems(
      ctx.db,
      c.id,
      [...have].filter(([key, img]) => !wanted.has(key) || !fits(img, orientation)).map(([, img]) => img),
    );
    const missing = album.filter((p) => !have.has(photoKey(p.path)));
    let failure: unknown;
    let added = 0;
    for (let i = 0; i < missing.length; i += PARALLEL) {
      const slice = missing.slice(i, i + PARALLEL);
      const batch = await Promise.allSettled(slice.map((p) => savePhoto(ctx.db, p)));
      const keep: Image[] = [];
      const drop: Image[] = [];
      batch.forEach((r, j) => {
        if (r.status === 'rejected') failure ??= r.reason;
        else if (r.value && fits(r.value, orientation)) keep.push(r.value);
        else if (r.value) {
          drop.push(r.value);
          skip.add(`${orientation}:${photoKey(slice[j].path)}`);
        }
      });
      // Deleted while it synced: what was just downloaded goes too.
      if (!exists(ctx.db, c.id)) {
        await discard(ctx.db, [...keep, ...drop]);
        ctx.log.info({ collection: c.id }, 'Google Photos sync stopped: the collection was deleted');
        return;
      }
      addItems(ctx.db, c.id, keep.map((img) => img.id));
      await discard(ctx.db, drop);
      added += keep.length;
      // Each batch shows as it comes in.
      refreshCount(ctx.db, c.id);
    }
    if (added) ctx.log.info({ collection: c.id, added, album: album.length }, 'Google Photos pictures added');
    if (failure) throw failure;
    ctx.db.update(schema.collections).set({ lastSync: now, syncError: null }).where(eq(schema.collections.id, c.id)).run();
    failedAt.delete(c.id);
  } catch (err) {
    ctx.log.warn({ err, collection: c.id }, 'Google Photos sync failed');
    failedAt.set(c.id, now);
    ctx.db.update(schema.collections).set({ syncError: storeError(err) }).where(eq(schema.collections.id, c.id)).run();
    recordServiceError(ctx.db, err, { action: 'collection_sync', collectionId: c.id, service: 'gphotos' });
  } finally {
    busy.delete(c.id);
    refreshCount(ctx.db, c.id);
  }
}

/** Whether to look at the album again: never looked at, or not for a while. */
export const gphotosIsDue = (c: Collection, now: Date) => !c.lastSync || now.getTime() - c.lastSync > SYNC_EVERY_MS;

/**
 * Called every minute by the scheduler: sync the albums that are due. A sync downloads the photos, so
 * it runs here and not while a Canvas waits for its picture.
 */
export async function syncDueAlbums(ctx: Ctx, now = Date.now()) {
  const cols = ctx.db.select().from(schema.collections).where(eq(schema.collections.type, 'gphotos')).all();
  for (const c of cols) {
    const retryWait = now - (failedAt.get(c.id) ?? 0) < RETRY_MS;
    if (!busy.has(c.id) && !retryWait && gphotosIsDue(c, new Date(now))) await refreshGPhotos(ctx, c, now);
  }
}

/** A shared Google Photos album: its photos, kept in step with the album. */
export const gphotosSource: Source = {
  id: 'gphotos',
  group: 'yours',
  // Always ready: a public album needs no key.
  fill: {
    types: ['gphotos'],
    // The first sync downloads the whole album.
    background: true,
    checkConfig: (config) => checkGPhotosConfig(config),
    refresh: (ctx, c) => refreshGPhotos(ctx, c),
    isDue: gphotosIsDue,
    isBusy: (id) => busy.has(id),
    pregenerate: (ctx, now) => syncDueAlbums(ctx, now),
    forget: (_db, id) => {
      unfit.delete(id);
      failedAt.delete(id);
    },
  },
};
