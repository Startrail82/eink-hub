import fs from 'node:fs/promises';
import path from 'node:path';
import { and, desc, eq, inArray, notInArray } from 'drizzle-orm';
import { config } from '../../config.js';
import { getSetting, schema, type DB } from '../../db/index.js';
import { deleteImage } from '../images.js';
import { refreshCount } from '../collections.js';
import { HttpError } from '../context.js';
import { sources, type BrowseItem, type Source } from './index.js';

const PAGE = 120;

/**
 * The pictures of the Uploads source: local files that no source brought in (AI, weather, the NASA
 * picture of the day). A picture in an automatic collection belongs to its source, even when it is
 * also in a hand-picked one.
 */
export function uploadsOnly(db: DB) {
  const madeTypes = sources().flatMap((s) => s.fill?.types ?? []);
  const made = db
    .select({ id: schema.collectionItems.imageId })
    .from(schema.collectionItems)
    .innerJoin(schema.collections, eq(schema.collections.id, schema.collectionItems.collectionId))
    .where(inArray(schema.collections.type, madeTypes));
  return and(eq(schema.images.source, 'local'), notInArray(schema.images.id, made))!;
}

/** Whether people may upload pictures to the hub (Settings → Photo sources). On unless turned off. */
export const uploadsEnabled = (db: DB) => getSetting(db, 'uploadsEnabled') !== '0';

/** How many pictures were uploaded and how much disk their files take. */
export async function uploadsUsage(db: DB) {
  const rows = db.select({ filePath: schema.images.filePath }).from(schema.images).where(uploadsOnly(db)).all();
  let bytes = 0;
  for (const file of new Set(rows.map((r) => r.filePath).filter((f): f is string => !!f))) {
    bytes += await fs.stat(path.join(config.originalsDir, file)).then((s) => s.size, () => 0);
  }
  return { count: rows.length, bytes };
}

/** Delete every uploaded picture, from the hub and from every collection it was in. */
export async function deleteAllUploads(db: DB) {
  const imgs = db.select().from(schema.images).where(uploadsOnly(db)).all();
  const touched = new Set(
    imgs.length
      ? db
          .select({ c: schema.collectionItems.collectionId })
          .from(schema.collectionItems)
          .where(inArray(schema.collectionItems.imageId, imgs.map((i) => i.id)))
          .all()
          .map((r) => r.c)
      : [],
  );
  for (const img of imgs) await deleteImage(db, img);
  for (const c of touched) refreshCount(db, c);
  return { deleted: imgs.length };
}

const orientationOf = (w: number | null, h: number | null): BrowseItem['orientation'] => (!w || !h ? null : w === h ? 'square' : w > h ? 'landscape' : 'portrait');

/**
 * Your own uploads: pictures you put on the hub yourself. It only browses: it fills no automatic
 * collection, you pick pictures from it for a hand-picked collection (`manual`).
 */
export const uploadsSource: Source = {
  id: 'uploads',
  configured: uploadsEnabled,
  browse: {
    async items(ctx, query) {
      const page = Math.max(1, Number(query.page) || 1);
      const rows = ctx.db
        .select()
        .from(schema.images)
        .where(uploadsOnly(ctx.db))
        .orderBy(desc(schema.images.createdAt), desc(schema.images.id))
        .limit(PAGE + 1)
        .offset((page - 1) * PAGE)
        .all();
      return {
        items: rows.slice(0, PAGE).map((i) => ({
          id: String(i.id),
          name: i.originalName ?? undefined,
          takenAt: i.takenAt ?? i.createdAt,
          orientation: orientationOf(i.width, i.height),
          thumb: `/api/images/${i.id}/thumb`,
        })),
        nextPage: rows.length > PAGE ? page + 1 : null,
      };
    },
    // Uploads are already pictures of the hub: only check that they are still there.
    async import(ctx, ids) {
      const wanted = ids.map(Number).filter((n) => Number.isInteger(n));
      const found = new Set(ctx.db.select({ id: schema.images.id }).from(schema.images).where(inArray(schema.images.id, wanted)).all().map((r) => r.id));
      if (wanted.length !== ids.length || wanted.some((n) => !found.has(n))) throw new HttpError(404, 'image_not_found');
      return wanted;
    },
  },
};
