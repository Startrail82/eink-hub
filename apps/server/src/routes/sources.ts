import type { FastifyInstance } from 'fastify';
import { sources, typesOf, type Source } from '../lib/sources/index.js';
import { addItems, manualCollection } from '../lib/collections.js';
import { HttpError, type Ctx } from '../lib/context.js';
import { displayImage } from '../lib/display.js';
import { deleteAllUploads, uploadsEnabled, uploadsUsage } from '../lib/sources/uploads.js';

/** The source with this id, which must be able to browse. */
function browsable(id: string): Source & Required<Pick<Source, 'browse'>> {
  const s = sources().find((x) => x.id === id);
  if (!s) throw new HttpError(404, 'source_not_found');
  if (!s.browse) throw new HttpError(400, 'source_cannot_browse');
  return s as Source & Required<Pick<Source, 'browse'>>;
}

/** What the sources are and can do, and how to look through the ones that can browse. */
export function sourceRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get('/api/sources', async () =>
    sources().map((s) => ({
      id: s.id,
      /** What it can do: `browse` single pictures for a hand-picked collection, `fill` automatic collections. */
      capabilities: [...(s.browse ? ['browse'] : []), ...(s.fill ? ['fill'] : [])],
      /** The automatic collection types it fills; none when it only browses. */
      collectionTypes: typesOf(s),
      /** Whether it is set up and ready to use. */
      configured: s.configured?.(ctx.db) ?? true,
    })),
  );

  /** One page of what a source has: `?page=` and whatever else the source understands. */
  app.get<{ Params: { id: string }; Querystring: Record<string, string> }>('/api/sources/:id/items', async (req) =>
    browsable(req.params.id).browse.items(ctx, req.query ?? {}),
  );

  /** Bring pictures of a source into the hub, and optionally into a hand-picked collection or onto a Canvas. */
  app.post<{ Params: { id: string }; Body: { ids: string[]; collectionId?: number; frameId?: number; fit?: 'cover' | 'contain' | 'blur'; bg?: string } }>(
    '/api/sources/:id/import',
    async (req) => {
      const source = browsable(req.params.id);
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
