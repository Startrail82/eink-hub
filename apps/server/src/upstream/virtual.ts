/**
 * Virtual frames: a browser shows the Canvas (an old tablet, a kiosk screen, a TV).
 *
 * `/v/<token>` is a full-screen page that polls `/v/<token>/display` like a DIY frame polls
 * Open Frame. The link alone shows nothing: one browser is paired with the frame, and only that
 * browser is served. Pairing is open for an hour after the frame is added or "Pair a screen" is
 * pressed; the page then POSTs to `/v/<token>/pair` (a script, so link previews in chat apps
 * don't pair themselves) and gets a key, kept in an HttpOnly cookie and in localStorage.
 *
 * `/v/img/<image token>` is the picture itself, for clients that can't keep a cookie (Home
 * Assistant, smart displays). It is off until switched on, and has a token of its own.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { schema } from '../db/index.js';
import type { Frame } from '../db/schema.js';
import { formatExt, formatMime } from '../imaging/pipeline.js';
import { renderTarget } from '../device/drivers/index.js';
import { qrUrl, type Ctx } from '../lib/context.js';
import { assignmentOptions, getAssignment, renderWelcomeFor } from '../lib/display.js';
import { getImage, renderFor } from '../lib/images.js';
import { pollSeconds, servePull } from '../lib/pull.js';
import { remakeForResize } from '../lib/weather/report.js';
import { requestLang, tr } from '../i18n.js';
import { kioskPage } from './kioskPage.js';
import { frameByToken } from './openframe.js';

/** How long the kiosk link pairs a new screen after the frame is added or "Pair a screen" is pressed. */
export const PAIR_WINDOW_MS = 60 * 60_000;
/** Browsers cap cookies at 400 days; it is set again on every poll, so a screen in use never loses it. */
const KEY_MAX_AGE_S = 400 * 24 * 3600;
const KEY_HEADER = 'x-kiosk-key';
const cookieName = (frame: Pick<Frame, 'id'>) => `eink_vf_${frame.id}`;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** The key this request carries: the cookie, or the copy the page kept in localStorage. */
function keyOf(req: FastifyRequest, frame: Frame) {
  const header = req.headers[KEY_HEADER];
  return req.cookies[cookieName(frame)] || (typeof header === 'string' ? header : '');
}

/** Whether the request comes from the browser paired with this frame. */
function pairedKey(req: FastifyRequest, frame: Frame) {
  const key = keyOf(req, frame);
  const want = frame.config?.kioskKeyHash;
  if (!key || !want) return null;
  const a = Buffer.from(sha256(key));
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? key : null;
}

const pairingOpen = (frame: Frame, now = Date.now()) => (frame.config?.pairUntil ?? 0) > now;

function setKey(req: FastifyRequest, reply: FastifyReply, frame: Frame, key: string) {
  reply.setCookie(cookieName(frame), key, { path: '/v/', httpOnly: true, sameSite: 'lax', secure: req.protocol === 'https', maxAge: KEY_MAX_AGE_S });
}

/** A Virtual frame by its image-link token (kept in config: there are only ever a few). */
function frameByImageToken(ctx: Ctx, token: string) {
  if (!token) return undefined;
  return ctx.db
    .select()
    .from(schema.frames)
    .where(eq(schema.frames.kind, 'virtual'))
    .all()
    .find((f) => f.config?.imageToken === token);
}

type SizeQuery = { w?: string; h?: string; current?: string };
type TokenParams = { token: string };

/** The window size the page sends (device pixels), or null when missing or out of range. */
function windowSize(q: SizeQuery) {
  const w = Math.round(Number(q.w));
  const h = Math.round(Number(q.h));
  return w >= 100 && h >= 100 && w <= 4096 && h <= 4096 ? { w, h } : null;
}

/** In auto mode the Canvas takes the size and shape of the window showing it. */
function sizeFrom(frame: Frame, q: SizeQuery): Partial<Frame> {
  const size = frame.config?.sizeMode === 'manual' ? null : windowSize(q);
  if (!size) return {};
  const { w, h } = size;
  return {
    width: Math.min(w, h),
    height: Math.max(w, h),
    orientation: w > h ? 'landscape' : 'portrait',
    // Same keys a BLOOMIN8 reports: the Canvas page then shows the size as reported, not editable.
    lastInfo: { ...(frame.lastInfo ?? {}), width: w, height: h },
  };
}

/** A cached render's file, whatever format it was drawn in. */
async function renderFile(hash: string) {
  for (const ext of ['jpg', 'png', 'bmp']) {
    const file = path.join(config.cacheDir, `${hash}.${ext}`);
    try {
      await fs.access(file);
      return { file, ext };
    } catch {
      // try the next format
    }
  }
  return null;
}

/**
 * What the screen should show now: something new (queued photo, welcome, due rotation), else
 * what it showed last. That one is drawn again when the window changed size or shape, or the
 * palette changed, so a tablet turned sideways doesn't keep a picture for the other shape.
 */
async function current(ctx: Ctx, req: FastifyRequest, frame: Frame, q: SizeQuery) {
  const now = new Date();
  const seen = sizeFrom(frame, q);
  const updated = { ...frame, ...seen };
  const { rendered, imageId, next } = await servePull(ctx, updated, { qrUrl: qrUrl(ctx.db, req), seen, now });
  const next_poll_s = pollSeconds(ctx, updated, next, now);
  let hash = rendered?.hash ?? updated.currentRender ?? null;
  let ext = rendered?.ext;
  if (rendered) {
    ctx.db.update(schema.frames).set({ currentRender: rendered.hash, ...(imageId ? { currentImageId: imageId } : {}) }).where(eq(schema.frames.id, frame.id)).run();
  } else if (hash) {
    const resized = updated.width !== frame.width || updated.height !== frame.height || updated.orientation !== frame.orientation;
    const changed = resized || (await renderFile(hash))?.ext !== formatExt(renderTarget(updated).format);
    // A weather report is made again for the new size; until then the one on screen is fitted to it.
    if (resized) remakeForResize(ctx, frame.id);
    if (changed) {
      const fresh = await redraw(ctx, req, getFrameRow(ctx, frame.id)).catch((err) => {
        ctx.log.warn({ err, frame: frame.id }, 'virtual frame: redraw failed');
        return null;
      });
      if (fresh) {
        hash = fresh.hash;
        ext = fresh.ext;
        ctx.db.update(schema.frames).set({ currentRender: hash }).where(eq(schema.frames.id, frame.id)).run();
      }
    }
  }
  if (hash && !ext) ext = (await renderFile(hash))?.ext;
  return { hash: ext ? hash : null, ext, next_poll_s };
}

const getFrameRow = (ctx: Ctx, id: number) => ctx.db.select().from(schema.frames).where(eq(schema.frames.id, id)).get()!;

/** The picture on screen, drawn again for the frame as it is now. */
function redraw(ctx: Ctx, req: FastifyRequest, frame: Frame) {
  if (frame.currentImageId) {
    return renderFor(ctx, getImage(ctx.db, frame.currentImageId), frame, assignmentOptions(ctx.db, getAssignment(ctx.db, frame.id)));
  }
  return renderWelcomeFor(ctx.db, frame, qrUrl(ctx.db, req));
}

const notFound = (reply: FastifyReply) => reply.code(404).header('cache-control', 'no-store').send({ error: 'unknown link' });

export function virtualRoutes(app: FastifyInstance, ctx: Ctx) {
  // The page itself holds nothing private: without the key it shows no name and no picture.
  app.get<{ Params: TokenParams }>('/v/:token', async (req, reply) => {
    const frame = frameByToken(ctx, req.params.token, 'virtual');
    if (!frame) return notFound(reply);
    const key = pairedKey(req, frame);
    if (key) setKey(req, reply, frame, key);
    return reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .header('referrer-policy', 'no-referrer')
      .header('x-robots-tag', 'noindex')
      .send(kioskPage(key ? frame.name : 'E-Ink Hub', tr(requestLang(req, ctx.db), 'kiosk_not_paired')));
  });

  // The page asks to become the frame's screen. Only while pairing is open; a new screen replaces the old one.
  app.post<{ Params: TokenParams }>('/v/:token/pair', async (req, reply) => {
    const frame = frameByToken(ctx, req.params.token, 'virtual');
    if (!frame) return notFound(reply);
    reply.header('cache-control', 'no-store');
    if (pairedKey(req, frame)) return { ok: true };
    if (!pairingOpen(frame)) return reply.code(403).send({ error: 'pairing_closed' });
    const key = crypto.randomBytes(24).toString('base64url');
    const { pairUntil: _closed, ...rest } = frame.config ?? {};
    const agent = String(req.headers['user-agent'] ?? '').slice(0, 200) || undefined;
    ctx.db
      .update(schema.frames)
      // A new screen replaces the old one, so the size set for that one no longer applies.
      .set({ config: { ...rest, kioskKeyHash: sha256(key), pairedAt: Date.now(), pairedAgent: agent }, diagonal: null })
      .where(eq(schema.frames.id, frame.id))
      .run();
    setKey(req, reply, frame, key);
    req.log.info({ frame: frame.id }, `virtual frame: screen paired with ${frame.name}`);
    return { ok: true, key };
  });

  // What the kiosk page polls: the picture to show and when to ask again.
  app.get<{ Params: TokenParams; Querystring: SizeQuery }>('/v/:token/display', async (req, reply) => {
    const frame = frameByToken(ctx, req.params.token, 'virtual');
    if (!frame) return notFound(reply);
    reply.header('cache-control', 'no-store');
    const key = pairedKey(req, frame);
    if (!key) return reply.code(401).send({ error: 'not_paired', pairing: pairingOpen(frame) });
    // Keeps the cookie alive, and puts it back if the browser lost it but the page kept the key.
    setKey(req, reply, frame, key);
    const { hash, ext, next_poll_s } = await current(ctx, req, frame, req.query);
    if (!hash || hash === req.query.current) return { action: 'none', next_poll_s };
    return { action: 'show', id: hash, image_url: `/v/${frame.upstreamToken}/r/${hash}.${ext}`, next_poll_s };
  });

  // One render, by hash, for the paired screen: the page swaps it in once it has loaded.
  app.get<{ Params: TokenParams & { file: string } }>('/v/:token/r/:file', async (req, reply) => {
    const frame = frameByToken(ctx, req.params.token, 'virtual');
    const m = req.params.file.match(/^([a-f0-9]{40})\.(jpg|png|bmp)$/);
    if (!frame || !m || !pairedKey(req, frame)) return notFound(reply);
    try {
      const buf = await fs.readFile(path.join(config.cacheDir, `${m[1]}.${m[2]}`));
      return reply.header('content-type', formatMime(m[2])).header('cache-control', 'private, max-age=86400, immutable').send(buf);
    } catch {
      return notFound(reply);
    }
  });

  // The image link: the picture on screen at a fixed URL, for anything that shows an image from a link.
  app.get<{ Params: { file: string }; Querystring: SizeQuery }>('/v/img/:file', async (req, reply) => {
    const m = req.params.file.match(/^([A-Za-z0-9_-]+?)(?:\.(?:jpg|png))?$/);
    const frame = m ? frameByImageToken(ctx, m[1]) : undefined;
    if (!frame) return notFound(reply);
    const { hash, ext } = await current(ctx, req, frame, req.query);
    if (!hash || !ext) return reply.code(404).header('cache-control', 'no-store').send({ error: 'nothing to show yet' });
    reply.header('cache-control', 'no-cache').header('etag', `"${hash}"`).header('x-robots-tag', 'noindex');
    if (req.headers['if-none-match'] === `"${hash}"`) return reply.code(304).send();
    const buf = await fs.readFile(path.join(config.cacheDir, `${hash}.${ext}`));
    return reply.header('content-type', formatMime(ext)).send(buf);
  });
}
