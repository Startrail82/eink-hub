import { eq } from 'drizzle-orm';
import { schema } from '../../db/index.js';
import type { Collection } from '../../db/schema.js';
import { assetOrientation, matchesOrientation, type ImmichAsset, type ImmichClient, type OrientationFilter } from '../../immich/client.js';
import { refreshCount } from '../collections.js';
import { immichConfig, immichFor, type Ctx } from '../context.js';
import { storeError } from '../errors.js';
import { fillImmichSizes, upsertImmichAssets } from '../images.js';
import { recordServiceError } from '../servicelog.js';
import type { Source } from './index.js';

/** What Immich shows of a photo in a list. */
export const slimAsset = (a: ImmichAsset) => ({
  id: a.id,
  name: a.originalFileName,
  takenAt: a.localDateTime ?? a.fileCreatedAt,
  favorite: a.isFavorite,
  thumbhash: a.thumbhash,
  orientation: assetOrientation(a),
});

export interface ImmichSearch {
  kind?: 'smart' | 'metadata';
  query?: string;
  albumId?: string;
  personIds?: string[];
  favorites?: boolean;
  page?: number;
  all?: boolean;
}

/** One page of Immich photos for a smart search, an album, some people or the favourites. */
export async function searchImmich(ctx: Ctx, b: ImmichSearch) {
  const c = immichFor(ctx.db);
  // Whole album in one go so "select all" / orientation counts cover every photo, not just a page.
  if (b.all && b.kind === 'metadata' && b.albumId) {
    const items = await c.allMetadata({ albumIds: [b.albumId] });
    return { items: items.filter((a) => a.type === 'IMAGE').map(slimAsset), nextPage: null };
  }
  const page = Math.max(1, b.page ?? 1);
  const res =
    b.kind === 'smart'
      ? await c.searchSmart(b.query ?? '', page, 100)
      : await c.searchMetadata(
          {
            ...(b.albumId ? { albumIds: [b.albumId] } : {}),
            ...(b.personIds?.length ? { personIds: b.personIds } : {}),
            ...(b.favorites ? { isFavorite: true } : {}),
          },
          page,
          100,
        );
  return { items: res.assets.items.filter((a) => a.type === 'IMAGE').map(slimAsset), nextPage: res.assets.nextPage ? page + 1 : null };
}

/** Bring Immich photos into the hub as pictures (references to the photo, not copies). */
export async function importImmich(ctx: Ctx, assetIds: string[]): Promise<number[]> {
  const ids = upsertImmichAssets(
    ctx.db,
    assetIds.map((id) => ({ id, type: 'IMAGE' })),
  );
  // Bare ids carry no size: look it up in the background so orientation filters can use it.
  void fillImmichSizes(ctx, { ids }).catch((err) => ctx.log.debug({ err }, 'filling Immich sizes failed'));
  return ids;
}

/** Replace a collection's members with the given images, keeping source order. */
function replaceItems(ctx: Ctx, collectionId: number, imageIds: number[]) {
  ctx.db.transaction((tx) => {
    tx.delete(schema.collectionItems).where(eq(schema.collectionItems.collectionId, collectionId)).run();
    const seen = new Set<number>();
    imageIds.forEach((imageId, position) => {
      if (seen.has(imageId)) return;
      seen.add(imageId);
      tx.insert(schema.collectionItems).values({ collectionId, imageId, position }).run();
    });
  });
}

async function fetchAssets(immich: ImmichClient, c: Collection): Promise<ImmichAsset[]> {
  const cfg = c.config as Record<string, unknown>;
  switch (c.type) {
    case 'immich_album':
      return immich.allMetadata({ albumIds: [String(cfg.albumId)] });
    case 'immich_person':
      return immich.allMetadata({ personIds: (cfg.personIds as string[]) ?? [] });
    case 'immich_favorites':
      return immich.allMetadata({ isFavorite: true });
    case 'immich_smart':
      return immich.smartTop(String(cfg.query ?? ''), Number(cfg.limit ?? 100));
    case 'immich_memories':
      return (await immich.memories(memoriesDay())).flatMap((m) => m.assets);
    default:
      return [];
  }
}

const SYNC_EVERY_MS = 6 * 3600_000;

/**
 * Local day (YYYY-MM-DD) whose "on this day" memories to show. Shifted 15 min ahead so a
 * frame that wakes a few minutes before its 00:00 change already gets the new day.
 */
export function memoriesDay(now = new Date()): string {
  const d = new Date(now.getTime() + 15 * 60_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Immich collections follow the server: albums, people, favourites, a smart search, today's memories. */
export const immichSource: Source = {
  id: 'immich',
  group: 'yours',
  browse: {
    async items(ctx, q) {
      const kind = q.kind === 'smart' || q.q !== undefined ? 'smart' : 'metadata';
      const res = await searchImmich(ctx, {
        kind,
        query: q.q,
        albumId: q.albumId,
        personIds: q.personIds ? q.personIds.split(',').filter(Boolean) : undefined,
        favorites: q.favorites === '1' || q.favorites === 'true',
        all: q.all === '1' || q.all === 'true',
        page: Number(q.page) || 1,
      });
      return { ...res, items: res.items.map((a) => ({ ...a, thumb: `/api/immich/assets/${a.id}/thumbnail` })) };
    },
    import: importImmich,
  },
  configured: (db) => {
    const { url, apiKey } = immichConfig(db);
    return !!url && !!apiKey;
  },
  fill: {
    types: ['immich_album', 'immich_person', 'immich_favorites', 'immich_smart', 'immich_memories'],

    async refresh(ctx, c) {
      try {
        const filter = (c.config as { orientation?: OrientationFilter }).orientation;
        const assets = (await fetchAssets(immichFor(ctx.db), c)).filter((a) => matchesOrientation(a, filter));
        const ids = upsertImmichAssets(ctx.db, assets);
        replaceItems(ctx, c.id, ids);
        ctx.db.update(schema.collections).set({ lastSync: Date.now(), syncError: null }).where(eq(schema.collections.id, c.id)).run();
      } catch (err) {
        ctx.log.warn({ err, collection: c.id }, 'collection sync failed');
        ctx.db.update(schema.collections).set({ syncError: storeError(err) }).where(eq(schema.collections.id, c.id)).run();
        recordServiceError(ctx.db, err, { action: 'collection_sync', collectionId: c.id, service: 'immich' });
      }
      refreshCount(ctx.db, c.id);
    },

    isDue(c, now) {
      if (!c.lastSync) return true;
      if (c.type === 'immich_memories') return memoriesDay(new Date(c.lastSync)) !== memoriesDay(now);
      return now.getTime() - c.lastSync > SYNC_EVERY_MS;
    },
  },
};
