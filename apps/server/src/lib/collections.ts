import { eq, sql } from 'drizzle-orm';
import { schema, type DB } from '../db/index.js';
import type { Collection } from '../db/schema.js';
import { HttpError, type Ctx } from './context.js';
import { fillOf } from './sources/index.js';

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
  if (!c || !source || source.generated || source.background || !needsSync(c)) return;
  await syncCollection(ctx, c);
}

export function needsSync(c: Collection, now = new Date()): boolean {
  return fillOf(c.type)?.isDue?.(c, now) ?? false;
}
