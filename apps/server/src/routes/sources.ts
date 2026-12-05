import type { FastifyInstance } from 'fastify';
import { sources, typesOf } from '../lib/sources/index.js';
import type { Ctx } from '../lib/context.js';

/** What the sources are and can do, for the web app and for other clients. */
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
}
