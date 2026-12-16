import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { config } from './config.js';
import type { DB } from './db/index.js';
import { cookieSecret, setupAuth } from './auth/index.js';
import { DeviceError } from './device/client.js';
import { HttpError, type Ctx } from './lib/context.js';
import { requestLang, tr } from './i18n.js';
import { aiRoutes } from './routes/ai.js';
import { alertRoutes } from './routes/alerts.js';
import { frameRoutes } from './routes/frames.js';
import { immichRoutes } from './routes/immich.js';
import { libraryRoutes } from './routes/library.js';
import { sourceRoutes } from './routes/sources.js';
import { logRoutes } from './routes/logs.js';
import { statsRoutes } from './routes/stats.js';
import { weatherRoutes } from './routes/weather.js';
import { createLogStream } from './lib/logbuffer.js';
import { upstreamRoutes } from './upstream/routes.js';
import { openFrameRoutes } from './upstream/openframe.js';
import { trmnlRoutes } from './upstream/trmnl.js';
import { virtualRoutes } from './upstream/virtual.js';
import { APP_VERSION } from './version.js';
import { checkUpdate } from './lib/updates.js';
import { errorBody, ServiceError } from './lib/errors.js';
import { recordServiceError } from './lib/servicelog.js';
import { logRequest } from './lib/redact.js';

export async function buildApp(db: DB, opts: { logger?: boolean; logDir?: string } = {}) {
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : { level: process.env.LOG_LEVEL ?? 'info', stream: createLogStream(opts.logDir), serializers: { req: logRequest } },
    trustProxy: true,
    bodyLimit: 10 * 1024 * 1024,
  });
  const ctx: Ctx = { db, log: app.log };

  await app.register(cookie, { secret: cookieSecret(db) });
  await app.register(multipart, { limits: { fileSize: 80 * 1024 * 1024, files: 200 } });

  app.setErrorHandler((err, req, reply) => {
    const lang = requestLang(req, db);
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: tr(lang, err.key, err.vars) });
    if (err instanceof ServiceError) {
      const route = req.routeOptions.url;
      const frameId = route?.startsWith('/api/frames/:id') || route?.startsWith('/api/frames/:frameId') ? Number((req.params as Record<string, string>).id ?? (req.params as Record<string, string>).frameId) : undefined;
      recordServiceError(db, err, { action: 'request', context: route ? `${req.method} ${route}` : undefined, frameId: Number.isFinite(frameId) ? frameId : undefined });
      if (err instanceof DeviceError) {
        const body = err.offline && !err.key ? { error: tr(lang, 'canvas_offline') } : errorBody(lang, err);
        return reply.code(err.offline ? 504 : 502).send({ ...body, offline: err.offline });
      }
      return reply.code(502).send(errorBody(lang, err));
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error({ err }, 'request failed');
    return reply.code(status).send({ error: (err as Error).message });
  });

  await setupAuth(app, db);
  app.get('/api/health', async () => ({ ok: true, version: APP_VERSION }));
  app.get('/api/update', async () => checkUpdate({ enabled: config.updateCheck }));
  upstreamRoutes(app, ctx);
  openFrameRoutes(app, ctx);
  trmnlRoutes(app, ctx);
  virtualRoutes(app, ctx);
  frameRoutes(app, ctx);
  libraryRoutes(app, ctx);
  sourceRoutes(app, ctx);
  immichRoutes(app, ctx);
  aiRoutes(app, ctx);
  alertRoutes(app, ctx);
  logRoutes(app, ctx);
  statsRoutes(app, ctx);
  weatherRoutes(app, ctx);

  if (fs.existsSync(path.join(config.webDist, 'index.html'))) {
    await app.register(fastifyStatic, { root: config.webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      // A missing build asset must 404, not get the SPA page (it would be loaded as a script).
      if (req.url.startsWith('/api/') || req.url.startsWith('/assets/')) return reply.code(404).send({ error: 'Not found' });
      return reply.sendFile('index.html');
    });
  }

  return { app, ctx };
}
