import { and, eq, sql } from 'drizzle-orm';
import { schema, type DB } from '../db/index.js';
import type { Collection, Image } from '../db/schema.js';
import { HttpError, type Ctx } from './context.js';
import { deleteImage } from './images.js';
import { assertSourceEnabled, fillOf, sourceOf, typeEnabled } from './sources/index.js';

export function getCollection(db: DB, id: number): Collection {
  const c = db.select().from(schema.collections).where(eq(schema.collections.id, id)).get();
  if (!c) throw new HttpError(404, 'collection_not_found', { id });
  return c;
}

/** A hand-picked collection, the only kind pictures can be put into by hand (automatic ones are filled by their source). */
export function manualCollection(db: DB, id: number): Collection {
  const c = getCollection(db, id);
  if (c.type !== 'manual') throw new HttpError(400, 'manual_only');
  return c;
}

export function refreshCount(db: DB, collectionId: number) {
  db.update(schema.collections)
    .set({
      itemCount: sql`(SELECT COUNT(*) FROM collection_items WHERE collection_id = ${collectionId})`,
    })
    .where(eq(schema.collections.id, collectionId))
    .run();
}

export function addItems(db: DB, collectionId: number, imageIds: number[]) {
  db.transaction((tx) => {
    const max =
      tx
        .select({ m: sql<number>`COALESCE(MAX(position), -1)` })
        .from(schema.collectionItems)
        .where(eq(schema.collectionItems.collectionId, collectionId))
        .get()?.m ?? -1;
    imageIds.forEach((imageId, i) =>
      tx.insert(schema.collectionItems).values({ collectionId, imageId, position: max + 1 + i }).onConflictDoNothing().run(),
    );
  });
  refreshCount(db, collectionId);
}

/** Fill a dynamic collection from its source (Sync, "Generate now", and when it is created). */
export async function syncCollection(ctx: Ctx, c: Collection) {
  const source = fillOf(c.type);
  if (!source) return c;
  // A source the admin turned off fetches nothing: its collections keep the pictures they have.
  assertSourceEnabled(ctx.db, sourceOf(c.type)!.id);
  // A slow source (AI) carries on in the background; the answer is the collection as it is now.
  if (source.background) void source.refresh(ctx, c);
  else await source.refresh(ctx, c);
  return getCollection(ctx.db, c.id);
}

export { memoriesDay } from './sources/immich.js';

/**
 * Catch a dynamic collection up right before picking from it if it's stale (e.g. memories at midnight).
 * A Canvas change waits for this, so it is only for quick catch-ups: a source that makes pictures
 * (`generated` or `background`) is never waited for, it has its own `pregenerate` job.
 */
export async function prepareCollection(ctx: Ctx, collectionId: number) {
  const c = ctx.db.select().from(schema.collections).where(eq(schema.collections.id, collectionId)).get();
  const source = c && fillOf(c.type);
  if (!c || !source || source.generated || source.background || !typeEnabled(ctx.db, c.type) || !needsSync(c)) return;
  await syncCollection(ctx, c);
}

export function needsSync(c: Collection, now = new Date()): boolean {
  return fillOf(c.type)?.isDue?.(c, now) ?? false;
}

/**
 * Drop the oldest pictures beyond `keep` from the collection, never one that is on a frame (or queued
 * for it). A picture that is also in another collection stays there.
 */
export async function prune(db: DB, collectionId: number, keep: number) {
  if (keep <= 0) return;
  const members = db
    .select({ img: schema.images })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(eq(schema.collectionItems.collectionId, collectionId))
    .all()
    .map((r) => r.img)
    .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  await dropItems(db, collectionId, members.slice(keep));
  refreshCount(db, collectionId);
}

/**
 * Take pictures out of an automatic collection, except one that is on a frame (or queued for it). A
 * picture leaves only this collection; it is deleted when no other collection holds it (someone may
 * have added a favourite to a manual collection). The caller refreshes the count.
 */
export async function dropItems(db: DB, collectionId: number, images: Image[]) {
  const onScreen = new Set(
    db
      .select({ a: schema.frames.currentImageId, b: schema.frames.pendingImageId })
      .from(schema.frames)
      .all()
      .flatMap((f) => [f.a, f.b])
      .filter((n): n is number => n != null),
  );
  for (const img of images) {
    if (onScreen.has(img.id)) continue;
    db.delete(schema.collectionItems).where(and(eq(schema.collectionItems.collectionId, collectionId), eq(schema.collectionItems.imageId, img.id))).run();
    const elsewhere = db.select().from(schema.collectionItems).where(eq(schema.collectionItems.imageId, img.id)).get();
    if (!elsewhere) await deleteImage(db, img);
  }
}
