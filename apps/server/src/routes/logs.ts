import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { schema } from '../db/index.js';
import { getFrame } from '../lib/display.js';
import type { Ctx } from '../lib/context.js';
import { clearLogs, formatEntry, queryLogs, type LogLevel } from '../lib/logbuffer.js';
import { APP_VERSION } from '../version.js';
import { requestLang } from '../i18n.js';
import { clearServiceErrors, formatServiceError, listServiceErrors } from '../lib/servicelog.js';

const LEVELS = ['debug', 'info', 'warn', 'error'];
const level = (v?: string) => (LEVELS.includes(v ?? '') ? (v as LogLevel) : undefined);
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const attachment = (name: string) => `attachment; filename="${name}"`;
/** First lines of a downloaded log: what it is, from which version and when, for whoever reads it in an issue. */
const fileHeader = (what: string) => `E-Ink Hub v${APP_VERSION} · ${what} · ${new Date().toISOString()}\n`;

export function logRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  app.get<{ Querystring: { level?: string; frame?: string; q?: string; limit?: string } }>('/api/logs', async (req) => {
    const { frame, q, limit } = req.query;
    return queryLogs({ level: level(req.query.level), frame: frame ? +frame : undefined, q, limit: Math.min(+(limit ?? 500) || 500, 2000) });
  });

  app.delete('/api/logs', async () => {
    clearLogs();
    return { ok: true };
  });

  app.get<{ Querystring: { level?: string } }>('/api/logs/download', async (req, reply) => {
    const lines = queryLogs({ level: level(req.query.level) ?? 'debug' }).map(formatEntry);
    return reply
      .header('Content-Type', 'text/plain; charset=utf-8')
      .header('Content-Disposition', attachment(`eink-hub-${stamp()}.log`))
      .send([fileHeader('Hub log'), ...lines].join('\n') + '\n');
  });

  /** Failures of outside services, newest first, with the message in the reader's language. */
  app.get<{ Querystring: { service?: string } }>('/api/logs/services', async (req) => listServiceErrors(db, requestLang(req, db), { service: req.query.service || undefined }));

  /**
   * The failures as a text file to attach to an issue: in English whatever the UI's language, with the
   * Hub's version, and with the same filters as the page (service, Canvas, text).
   */
  app.get<{ Querystring: { service?: string; frame?: string; q?: string } }>('/api/logs/services/download', async (req, reply) => {
    const { service, frame, q } = req.query;
    const needle = q?.trim().toLowerCase();
    const lines = listServiceErrors(db, 'en', { service: service || undefined, limit: 500 })
      .filter((e) => !frame || e.frameId === +frame)
      .map(formatServiceError)
      .filter((l) => !needle || l.toLowerCase().includes(needle));
    return reply
      .header('Content-Type', 'text/plain; charset=utf-8')
      .header('Content-Disposition', attachment(`eink-hub-service-errors-${stamp()}.log`))
      .send([fileHeader('Service errors'), ...(lines.length ? lines : ['(none)'])].join('\n') + '\n');
  });

  app.delete('/api/logs/services', async () => {
    clearServiceErrors(db);
    return { ok: true };
  });

  /** Everything the Hub knows about one Canvas: its state, recent images shown and its log lines. */
  app.get<{ Params: { id: string } }>('/api/frames/:id/log', async (req, reply) => {
    const f = getFrame(db, +req.params.id);
    const history = db
      .select()
      .from(schema.history)
      .where(eq(schema.history.frameId, f.id))
      .orderBy(desc(schema.history.shownAt))
      .limit(200)
      .all();
    const { upstreamToken: _token, ...state } = f;
    const out = [
      `E-Ink Hub v${APP_VERSION} · Canvas "${f.name}" (id ${f.id}) · ${new Date().toISOString()}`,
      '',
      '== State ==',
      JSON.stringify(state, null, 2),
      '',
      `== Images shown (last ${history.length}) ==`,
      ...history.map((h) => `${new Date(h.shownAt).toISOString()} ${h.method} image=${h.imageId} ${h.success === false ? 'FAILED' : 'ok'}${h.battery != null ? ` battery=${h.battery}` : ''}`),
      '',
      '== Log ==',
      ...queryLogs({ level: 'debug', frame: f.id }).map(formatEntry),
    ];
    return reply
      .header('Content-Type', 'text/plain; charset=utf-8')
      .header('Content-Disposition', attachment(`canvas-${f.id}-${stamp()}.log`))
      .send(out.join('\n') + '\n');
  });
}
