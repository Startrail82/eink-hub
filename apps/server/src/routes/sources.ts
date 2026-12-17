import type { FastifyInstance } from 'fastify';
import { assertSourceEnabled, setSourceEnabled, sourceEnabled, sources, typesOf, type Source } from '../lib/sources/index.js';
import { addItems, manualCollection } from '../lib/collections.js';
import { HttpError, type Ctx } from '../lib/context.js';
import type { DB } from '../db/index.js';
import { displayImage } from '../lib/display.js';
import { deleteAllUploads, uploadsEnabled, uploadsUsage } from '../lib/sources/uploads.js';

/** The source with this id. */
function sourceById(id: string): Source {
  const s = sources().find((x) => x.id === id);
  if (!s) throw new HttpError(404, 'source_not_found');
  return s;
}

/** The source with this id, which must be on and able to browse. */
function browsable(db: DB, id: string): Source & Required<Pick<Source, 'browse'>> {
  const s = sourceById(id);
  if (!s.browse) throw new HttpError(400, 'source_cannot_browse');
  assertSourceEnabled(db, s.id);
  return s as Source & Required<Pick<Source, 'browse'>>;
}

/** What the sources are and can do, and how to look through the ones that can browse. */
export function sourceRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get('/api/sources', async () =>
    sources().map((s) => ({
      id: s.id,
      /** Its group in Settings: `yours`, `web` or `hub`. The list comes in the order to show it. */
      group: s.group,
      /** What it can do: `browse` single pictures for a hand-picked collection, `fill` automatic collections. */
      capabilities: [...(s.browse ? ['browse'] : []), ...(s.fill ? ['fill'] : [])],
      /** The automatic collection types it fills; none when it only browses. */
      collectionTypes: typesOf(s),
      /** Whether the admin left it on (Settings → Photo sources). */
      enabled: sourceEnabled(ctx.db, s.id),
      /** Whether it is set up and ready to use. */
      configured: s.configured?.(ctx.db) ?? true,
    })),
  );

  /** Turn a source on or off (admin only, as every `/api/settings/` route). */
  app.put<{ Params: { id: string }; Body: { enabled?: boolean } }>('/api/settings/sources/:id', async (req) => {
    const s = sourceById(req.params.id);
    if (typeof req.body?.enabled !== 'boolean') throw new HttpError(400, 'enabled_missing');
    setSourceEnabled(ctx.db, s.id, req.body.enabled);
    return { id: s.id, enabled: req.body.enabled };
  });

  /** One page of what a source has: `?page=` and whatever else the source understands. */
  app.get<{ Params: { id: string }; Querystring: Record<string, string> }>('/api/sources/:id/items', async (req) =>
    browsable(ctx.db, req.params.id).browse.items(ctx, req.query ?? {}),
  );

  /** Bring pictures of a source into the hub, and optionally into a hand-picked collection or onto a Canvas. */
  app.post<{ Params: { id: string }; Body: { ids: string[]; collectionId?: number; frameId?: number; fit?: 'cover' | 'contain' | 'blur'; bg?: string } }>(
    '/api/sources/:id/import',
    async (req) => {
      const source = browsable(ctx.db, req.params.id);
      const ids = (req.body?.ids ?? []).map(String);
      if (!ids.length) throw new HttpError(400, 'no_photos_selected');
      // Check the collection first: nothing is imported for a collection that can't take it.
      if (req.body.collectionId) manualCollection(ctx.db, req.body.collectionId);
      const imageIds = await source.browse.import(ctx, ids);
      if (req.body.collectionId) addItems(ctx.db, req.body.collectionId, imageIds);
      const display = req.body.frameId ? await displayImage(ctx, req.body.frameId, imageIds[0], { fit: req.body.fit, bg: req.body.bg }) : undefined;
      return { imageIds, display };
    },
  );

  // Settings → Photo sources → Uploads (admin only: under /api/settings/).
  app.get('/api/settings/uploads', async () => ({ enabled: uploadsEnabled(ctx.db), ...(await uploadsUsage(ctx.db)) }));
  app.delete('/api/settings/uploads/items', async () => deleteAllUploads(ctx.db));
}
