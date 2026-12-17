import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { schema, setSetting, type DB } from '../db/index.js';
import { FRAME_COLORS, FRAME_STYLES, SECRET_CONFIG_KEYS, type DisplayOptions, type Frame, type FrameAppearance, type FrameConfig } from '../db/schema.js';
import { bleStatus, normalizeMac } from '../device/ble.js';
import { DeviceError, FrameClient, type DeviceInfo, type Playlist } from '../device/client.js';
import { describeKind, driverFor, isFrameKind, palettes, type DeviceAction, type FrameKind, type ImageFormat } from '../device/drivers/index.js';
import { infoToFrame } from '../device/drivers/bloomin8.js';
import { SWITCHBOT_SIZES, SwitchBotApi, type SwitchBotSize } from '../device/drivers/switchbot.js';
import { discover } from '../device/discovery.js';
import { diagonalFromPart, frameDiagonal, reportedResolution, resolutionForDiagonal } from '../device/sizes.js';
import { HttpError, detectLocalUrl, localUrlSetting, qrUrl, type Ctx } from '../lib/context.js';
import { prepareCollection } from '../lib/collections.js';
import { ownImageIds } from '../lib/images.js';
import { assignmentOptions, chooseNextImage, deliverQueued, displayImage, getAssignment, getAssignments, getFrame, markOnline, pushWelcome, requeueWelcome } from '../lib/display.js';
import { wakeFrame, withWake } from '../lib/wake.js';
import { nextRun, parseSchedule } from '../lib/schedule.js';
import { requestLang, tr } from '../i18n.js';
import { isDefaultPill, resolvePill } from '../imaging/pill.js';
import { parsePlace } from '../lib/location.js';
import { recordServiceError } from '../lib/servicelog.js';
import { PAIR_WINDOW_MS } from '../upstream/virtual.js';
import { remakeForResize } from '../lib/weather/report.js';
import { framePause, parsePauseEnd, pausePlans, resumePlans } from '../lib/pause.js';

/** Every Canvas, in the order chosen in Mis Canvas › Ordenar. */
export const listFrames = (db: DB) => db.select().from(schema.frames).orderBy(asc(schema.frames.position), asc(schema.frames.id)).all();

/** The position a new Canvas gets: after all the others. */
export const nextFramePosition = (db: DB) =>
  db.select({ m: sql<number>`COALESCE(MAX(${schema.frames.position}), -1)` }).from(schema.frames).get()!.m + 1;

/** Puts the Canvases in this order. It must name every Canvas once, so none is lost or doubled. */
export function setFrameOrder(db: DB, ids: unknown) {
  const existing = db.select({ id: schema.frames.id }).from(schema.frames).all().map((f) => f.id);
  const valid =
    Array.isArray(ids) &&
    ids.every((id) => Number.isInteger(id)) &&
    ids.length === existing.length &&
    new Set(ids).size === ids.length &&
    existing.every((id) => ids.includes(id));
  if (!valid) throw new HttpError(400, 'canvas_order_invalid');
  db.transaction((tx) => {
    (ids as number[]).forEach((id, position) => tx.update(schema.frames).set({ position }).where(eq(schema.frames.id, id)).run());
  });
}

export async function refreshFrame(ctx: Ctx, frame: Frame, timeoutMs = 5000) {
  const driver = driverFor(ctx.db, frame);
  // Pull-only frames can't be asked; what we know comes from their last poll.
  if (!driver.info) return frame;
  try {
    const info = await driver.info(timeoutMs);
    markOnline(ctx.db, frame.id, true, info);
    if (driver.wakeModel === 'cloud') confirmCloudDelivery(ctx, frame, info.lastInfo);
  } catch (err) {
    markOnline(ctx.db, frame.id, false);
    // Asleep is normal for a Canvas; a refused SwitchBot token is not.
    recordServiceError(ctx.db, err, { action: 'status', frameId: frame.id });
    return getFrame(ctx.db, frame.id);
  }
  // It answered, so it is awake: hand it what is queued now (a cloud already has it).
  if (driver.wakeModel !== 'cloud') {
    await deliverQueued(ctx, frame).catch((err) => ctx.log.warn({ err, frame: frame.id }, 'queued delivery failed'));
  }
  return getFrame(ctx.db, frame.id);
}

/**
 * A cloud frame reports the URL of what it shows. Pictures are uploaded as base64, so that URL is
 * SwitchBot's own: once it changes after a push, the frame picked up the picture we sent.
 * (A URL with our render's hash in it, from when the cloud downloaded it from the hub, counts too.)
 * `frame` is the row before this status read, so its lastInfo holds the previous URL.
 */
export function confirmCloudDelivery(ctx: Ctx, frame: Frame, status: Record<string, unknown> | null | undefined) {
  const url = typeof status?.imageUrl === 'string' ? status.imageUrl : '';
  const before = typeof frame.lastInfo?.imageUrl === 'string' ? frame.lastInfo.imageUrl : '';
  const ours = !!frame.currentRender && url.includes(frame.currentRender);
  if (!url || (!ours && url === before)) return;
  const last = ctx.db.select().from(schema.history).where(eq(schema.history.frameId, frame.id)).orderBy(desc(schema.history.shownAt)).limit(1).get();
  if (last && last.success === null) ctx.db.update(schema.history).set({ success: true }).where(eq(schema.history.id, last.id)).run();
}

/** What the UI gets for a frame: no secrets, plus what it can do. */
export function publicFrame(ctx: Ctx, f: Frame) {
  const config = Object.fromEntries(Object.entries(f.config ?? {}).filter(([k]) => !(SECRET_CONFIG_KEYS as readonly string[]).includes(k)));
  const kind = describeKind(f);
  const online = kind.wakeModel === 'ble' ? stillAwake(f) : f.online;
  const assignments = getAssignments(ctx.db, f.id);
  return {
    ...f,
    online,
    config,
    ...frameDiagonal(f),
    // The device said its resolution on its last contact: nobody can change it here.
    resolutionReported: !!reportedResolution(f),
    ...kind,
    // The schedule that changes next (for clients with one schedule per Canvas), and all of them.
    assignment: getAssignment(ctx.db, f.id) ?? null,
    assignments,
    // Paused: no schedule runs and some were paused with the Canvas; until when, or null (see lib/pause.ts).
    ...framePause(assignments),
  };
}

/** The resolution a frame should take for a newly chosen size, or null to keep the one it has. */
function resolutionForSize(frame: Frame, diagonal: number | null) {
  if (diagonal == null || reportedResolution(frame)) return null;
  if (frame.kind === 'switchbot') {
    const size = SWITCHBOT_SIZES[String(diagonal) as SwitchBotSize];
    if (!size) throw new HttpError(400, 'size_unsupported', { sizes: Object.keys(SWITCHBOT_SIZES).map((k) => `${k}″`).join(', ') });
    return { ...size };
  }
  return resolutionForDiagonal(diagonal);
}

/**
 * A Canvas falls asleep by itself `max_idle` seconds after the last request, and nobody tells
 * the hub. Past that it is asleep, so the UI offers Wake instead of Sleep.
 */
export function stillAwake(f: Pick<Frame, 'online' | 'lastSeen' | 'lastInfo'>, now = Date.now()) {
  const idle = Number(f.lastInfo?.max_idle);
  if (!f.online || !f.lastSeen || !(idle > 0)) return f.online;
  return now - f.lastSeen < idle * 1000;
}

const parseFormat = (v: unknown): ImageFormat | undefined => {
  const f = v as Partial<ImageFormat> | undefined;
  if (!f || !['jpeg', 'png', 'bmp'].includes(f.type ?? '')) return undefined;
  return { type: f.type!, ...(f.palette && palettes.includes(f.palette) ? { palette: f.palette } : {}) };
};

const ACTIONS = ['wake', 'next', 'sleep', 'reboot', 'clear', 'whistle'] as const;
/** UI action → what the driver must support. */
const DEVICE_ACTIONS = { sleep: 'sleep', reboot: 'reboot', whistle: 'identify' } as const satisfies Record<string, DeviceAction>;

/** "192.168.1.6:80" and "192.168.1.6" are the same device. */
const sameHost = (a: string, b: string) => a.replace(/:80$/, '') === b.replace(/:80$/, '');
/** Serial number: identifies a Canvas even after its IP changes. */
const serialOf = (info: unknown) => {
  const sn = (info as DeviceInfo | null)?.sn;
  return typeof sn === 'string' && sn ? sn : null;
};

/** The frame already added for this host or serial, if any. */
function existingFrame(frames: Frame[], host: string, info?: DeviceInfo | null) {
  const sn = serialOf(info);
  return frames.find((f) => sameHost(f.host, host) || (sn && serialOf(f.lastInfo) === sn));
}

const newToken = () => crypto.randomBytes(18).toString('base64url');

export interface AddFrameBody {
  kind?: FrameKind;
  host?: string;
  name?: string;
  /** SwitchBot */
  token?: string;
  secret?: string;
  deviceId?: string;
  size?: SwitchBotSize;
  /** TRMNL: the device's MAC address (its `ID` header). */
  mac?: string;
  /** DIY / TRMNL: panel resolution as hung, and the format it wants. */
  width?: number;
  height?: number;
  format?: ImageFormat;
  /** How it hangs; defaults to the panel's shape (portrait for a BLOOMIN8). */
  orientation?: Frame['orientation'];
}

const parseOrientation = (o: unknown) => (o === 'portrait' || o === 'landscape' ? o : undefined);

/** Panel size → stored portrait-first, with the orientation it hangs in. */
function panel(width?: number, height?: number, fallback = { width: 800, height: 480 }) {
  const w = Number(width) || fallback.width;
  const h = Number(height) || fallback.height;
  return { width: Math.min(w, h), height: Math.max(w, h), orientation: w > h ? ('landscape' as const) : ('portrait' as const) };
}

const normalizeId = (mac: string) => mac.trim().toUpperCase();

/** Frames that aren't BLOOMIN8s: nothing to probe on the LAN, the details come from the form. */
async function addOtherFrame(ctx: Ctx, req: FastifyRequest, b: AddFrameBody & { kind: Exclude<FrameKind, 'bloomin8'> }) {
  const { db } = ctx;
  const all = db.select().from(schema.frames).all();
  const base = { upstreamToken: newToken(), createdAt: Date.now(), welcomeShown: false };
  let values: typeof schema.frames.$inferInsert;
  if (b.kind === 'switchbot') {
    if (!b.token?.trim() || !b.secret?.trim() || !b.deviceId?.trim()) throw new HttpError(400, 'switchbot_not_configured');
    const dup = all.find((f) => f.kind === 'switchbot' && f.config?.deviceId === b.deviceId);
    if (dup) throw new HttpError(409, 'canvas_already_added', { name: dup.name });
    const config: FrameConfig = { token: b.token.trim(), secret: b.secret.trim(), deviceId: b.deviceId.trim() };
    // Checks the credentials before saving them.
    const status = await new SwitchBotApi(config.token!, config.secret!).status(config.deviceId!);
    const size = SWITCHBOT_SIZES[b.size ?? '13.3'] ?? SWITCHBOT_SIZES['13.3'];
    values = {
      ...base,
      kind: 'switchbot',
      name: b.name?.trim() || 'SwitchBot AI Art Frame',
      host: `switchbot:${config.deviceId}`,
      deviceId: config.deviceId,
      model: `AI Art Frame ${b.size ?? '13.3'}"`,
      ...size,
      orientation: 'landscape',
      mode: 'push',
      config,
      online: true,
      lastSeen: Date.now(),
      battery: typeof status.battery === 'number' ? status.battery : null,
      lastInfo: status as Record<string, unknown>,
    };
  } else if (b.kind === 'virtual') {
    const count = all.filter((f) => f.kind === 'virtual').length;
    const defaultName = tr(requestLang(req, db), 'virtual_frame_name');
    values = {
      ...base,
      kind: 'virtual',
      name: b.name?.trim() || (count ? `${defaultName} ${count + 1}` : defaultName),
      host: 'virtual',
      // Until a browser opens it and says how big its window is.
      ...panel(b.width, b.height, { width: 1920, height: 1080 }),
      mode: 'pull',
      // The first browser to open the kiosk link within the hour becomes its screen.
      config: { sizeMode: 'auto', pairUntil: Date.now() + PAIR_WINDOW_MS },
    };
  } else {
    const mac = b.kind === 'trmnl' ? normalizeId(b.mac ?? '') : '';
    if (b.kind === 'trmnl' && !mac) throw new HttpError(400, 'trmnl_mac_missing');
    const dup = mac && all.find((f) => f.kind === 'trmnl' && f.deviceId === mac);
    if (dup) throw new HttpError(409, 'canvas_already_added', { name: dup.name });
    const format = parseFormat(b.format);
    values = {
      ...base,
      kind: b.kind,
      name: b.name?.trim() || (b.kind === 'trmnl' ? 'TRMNL' : 'Open Frame'),
      host: b.kind === 'trmnl' ? `trmnl:${mac}` : 'openframe',
      deviceId: mac || null,
      ...panel(b.width, b.height),
      mode: 'pull',
      config: format ? { format } : {},
    };
  }
  const orientation = parseOrientation(b.orientation);
  if (orientation) values.orientation = orientation;
  const frame = db.insert(schema.frames).values({ ...values, position: nextFramePosition(db) }).returning().get();
  req.log.info({ frame: frame.id, kind: frame.kind }, `${frame.kind} frame "${frame.name}" added`);
  return frame;
}

async function addFrame(ctx: Ctx, req: FastifyRequest, host: string, name?: string, orientation?: Frame['orientation']) {
  const { db } = ctx;
  let info: DeviceInfo | undefined;
  try {
    info = await new FrameClient(host, 6000).deviceInfo();
  } catch {
    // Allow adding an asleep frame; details fill in on first contact.
  }
  const dup = existingFrame(db.select().from(schema.frames).all(), host, info);
  if (dup) throw new HttpError(409, 'canvas_already_added', { name: dup.name });
  const frame = db
    .insert(schema.frames)
    .values({
      name: name?.trim() || String(info?.name ?? host),
      host,
      upstreamToken: newToken(),
      createdAt: Date.now(),
      position: nextFramePosition(db),
      online: !!info,
      lastSeen: info ? Date.now() : null,
      ...(info ? infoToFrame(info) : {}),
      ...(orientation ? { orientation } : {}),
    })
    .returning()
    .get();
  // First contact: greet with the welcome picture (QR to the hub). If asleep, it goes out on first wake.
  if (info) await pushWelcome(ctx, frame, qrUrl(db, req)).catch((err) => req.log.warn({ err }, 'welcome push failed'));
  return frame;
}

export function frameRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;
  /** On-device galleries, playlists, settings and pull mode only exist on a BLOOMIN8. */
  const bloomin8 = (frame: Frame) => {
    if (frame.kind !== 'bloomin8') throw new HttpError(400, 'unsupported_for_kind');
    return new FrameClient(frame.host);
  };
  const client = (id: number) => bloomin8(getFrame(db, id));

  app.get('/api/frames', async () => listFrames(db).map((f) => publicFrame(ctx, f)));

  // Mis Canvas › Ordenar: the whole list of ids, in the new order.
  app.put<{ Body: { ids?: unknown } }>('/api/frames/order', async (req) => {
    setFrameOrder(db, req.body?.ids);
    return listFrames(db).map((f) => publicFrame(ctx, f));
  });

  // Pause a Canvas, or all of them (#91): their running schedules are paused with it, until a set
  // time (then they resume by themselves) or with no end (`until` null). Resuming brings back the
  // schedules paused with the Canvas; those paused on their own stay paused. `skipped`: the schedules
  // (by name) left paused because they would clash.
  const skippedNames = (left: { collectionId: number; name: string | null }[]) =>
    left.map((a) => a.name || (db.select({ name: schema.collections.name }).from(schema.collections).where(eq(schema.collections.id, a.collectionId)).get()?.name ?? ''));
  app.put<{ Params: { id: string }; Body: { until?: unknown } }>('/api/frames/:id/pause', async (req) => {
    const frame = getFrame(db, +req.params.id);
    pausePlans(db, parsePauseEnd(req.body?.until), { frameIds: [frame.id], withCanvas: true });
    return publicFrame(ctx, getFrame(db, frame.id));
  });
  app.delete<{ Params: { id: string } }>('/api/frames/:id/pause', async (req) => {
    const frame = getFrame(db, +req.params.id);
    const skipped = skippedNames(resumePlans(db, [frame.id]));
    return { ...publicFrame(ctx, getFrame(db, frame.id)), skipped };
  });
  app.put<{ Body: { until?: unknown } }>('/api/frames/pause', async (req) => {
    pausePlans(db, parsePauseEnd(req.body?.until), { withCanvas: true });
    return listFrames(db).map((f) => publicFrame(ctx, f));
  });
  app.delete('/api/frames/pause', async () => {
    const skipped = skippedNames(resumePlans(db));
    return { frames: listFrames(db).map((f) => publicFrame(ctx, f)), skipped };
  });

  // SwitchBot: the account's Art Frames, to pick one when adding it.
  app.post<{ Body: { token?: string; secret?: string } }>('/api/switchbot/devices', async (req) => {
    const { token, secret } = req.body ?? {};
    if (!token?.trim() || !secret?.trim()) throw new HttpError(400, 'switchbot_not_configured');
    const added = new Set(db.select().from(schema.frames).all().filter((f) => f.kind === 'switchbot').map((f) => f.config?.deviceId));
    return (await new SwitchBotApi(token.trim(), secret.trim()).artFrames()).filter((d) => !added.has(d.deviceId));
  });

  app.post<{ Body: { subnet?: string; scan?: boolean } }>('/api/frames/discover', async (req) => {
    const frames = db.select().from(schema.frames).all();
    const known = new Set(frames.map((f) => f.host));
    const hubIp = (() => {
      try {
        return new URL(detectLocalUrl(db, req).url).hostname;
      } catch {
        return '';
      }
    })();
    const lanHints = [hubIp, ...[...known].map((h) => h.split(':')[0])].filter((ip) => !ip.startsWith('127.'));
    const found = await discover({ ...(req.body ?? {}), lanHints });
    // Canvases already added never show up. One found at a new IP (DHCP) keeps its entry and follows the address.
    return found.filter((f) => {
      const dup = existingFrame(frames, f.host, f.info);
      if (!dup) return true;
      if (!sameHost(dup.host, f.host)) db.update(schema.frames).set({ host: f.host }).where(eq(schema.frames.id, dup.id)).run();
      return false;
    });
  });

  app.post<{ Body: AddFrameBody }>('/api/frames', async (req) => {
    const b = req.body ?? {};
    const kind = b.kind ?? 'bloomin8';
    if (!isFrameKind(kind)) throw new HttpError(400, 'unknown_kind');
    if (kind !== 'bloomin8') return publicFrame(ctx, await addOtherFrame(ctx, req, { ...b, kind }));
    const host = b.host?.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (!host) throw new HttpError(400, 'host_missing');
    return publicFrame(ctx, getFrame(db, (await addFrame(ctx, req, host, b.name, parseOrientation(b.orientation))).id));
  });

  /** Virtual frames only: change its config and return it as the UI sees it. */
  const virtualConfig = (id: string, change: (c: FrameConfig, f: Frame) => FrameConfig) => {
    const frame = getFrame(db, +id);
    if (frame.kind !== 'virtual') throw new HttpError(400, 'unsupported_for_kind');
    db.update(schema.frames).set({ config: change({ ...frame.config }, frame) }).where(eq(schema.frames.id, frame.id)).run();
    return publicFrame(ctx, getFrame(db, frame.id));
  };

  // Let a screen pair: the next browser to open the kiosk link within the hour replaces the paired one.
  app.post<{ Params: { id: string } }>('/api/frames/:id/pair', async (req) => {
    req.log.info({ frame: +req.params.id }, 'virtual frame: pairing open');
    return virtualConfig(req.params.id, (c) => ({ ...c, pairUntil: Date.now() + PAIR_WINDOW_MS }));
  });

  // Forget the paired screen (and close pairing): the kiosk link serves nobody.
  app.post<{ Params: { id: string } }>('/api/frames/:id/unpair', async (req) => {
    req.log.info({ frame: +req.params.id }, 'virtual frame: screen unpaired');
    return virtualConfig(req.params.id, ({ kioskKeyHash: _k, pairedAt: _a, pairedAgent: _g, pairUntil: _u, ...c }) => c);
  });

  // The image link, off by default: on gives it a new token (the old image link stops working), off removes it.
  app.post<{ Params: { id: string }; Body: { enabled?: boolean } }>('/api/frames/:id/image-link', async (req) =>
    virtualConfig(req.params.id, ({ imageToken: _t, ...c }) => (req.body?.enabled ? { ...c, imageToken: newToken() } : c)),
  );

  app.get<{ Params: { id: string } }>('/api/frames/:id', async (req) => publicFrame(ctx, getFrame(db, +req.params.id)));

  app.patch<{
    Params: { id: string };
    Body: Partial<Pick<Frame, 'name' | 'host' | 'orientation' | 'rotate' | 'width' | 'height' | 'bleAutoWake'>> & {
      pullSchedule?: unknown;
      bleMac?: string | null;
      config?: Partial<Pick<FrameConfig, 'maxPollMinutes' | 'notifyUrl' | 'format' | 'sizeMode' | 'token' | 'secret'>> & { pill?: unknown; location?: unknown };
      /** Inches; null goes back to the inferred size. */
      diagonal?: number | null;
      appearance?: Partial<FrameAppearance>;
    };
  }>(
    '/api/frames/:id',
    async (req) => {
      const id = +req.params.id;
      const frame = getFrame(db, id);
      const b = req.body ?? {};
      const patch: Partial<Frame> = {};
      if (b.config) {
        const c = b.config;
        const next: FrameConfig = { ...frame.config };
        if (c.maxPollMinutes !== undefined) next.maxPollMinutes = Math.max(1, Math.min(24 * 60, Math.round(Number(c.maxPollMinutes)) || 60));
        if (c.notifyUrl !== undefined) next.notifyUrl = c.notifyUrl || undefined;
        if (c.format !== undefined) next.format = parseFormat(c.format);
        if (frame.kind === 'virtual' && (c.sizeMode === 'auto' || c.sizeMode === 'manual')) {
          next.sizeMode = c.sizeMode;
          // A size set by hand is the user's: forget the one the last browser window reported.
          if (c.sizeMode === 'manual') patch.lastInfo = { ...(frame.lastInfo ?? {}), width: undefined, height: undefined };
        }
        // Label colour: only what differs from the default is kept; null or nothing goes back to it.
        if (c.pill !== undefined) {
          const p = resolvePill(c.pill as { bg?: unknown } | null);
          next.pill = isDefaultPill(p) ? undefined : p;
        }
        // Where this Canvas is; null goes back to the hub's location.
        if (c.location !== undefined) next.location = parsePlace(c.location) ?? undefined;
        // Secrets are write-only: empty means "keep the saved one".
        if (c.token) next.token = c.token.trim();
        if (c.secret) next.secret = c.secret.trim();
        patch.config = next;
      }
      if (b.name) patch.name = b.name;
      if (b.host) patch.host = b.host;
      if (b.orientation === 'portrait' || b.orientation === 'landscape') patch.orientation = b.orientation;
      if (b.rotate === 90 || b.rotate === 270) patch.rotate = b.rotate;
      if (b.pullSchedule !== undefined) patch.pullSchedule = parseSchedule(b.pullSchedule);
      // Resolution by hand: only for a frame that doesn't report it and isn't tied to a model's.
      const byHand = b.width !== undefined || b.height !== undefined;
      if (byHand) {
        if (reportedResolution(frame)) throw new HttpError(400, 'resolution_reported');
        if (frame.kind === 'switchbot') throw new HttpError(400, 'resolution_fixed');
        const w = Number(b.width);
        const h = Number(b.height);
        const ok = (n: number) => Number.isInteger(n) && n >= 100 && n <= 4096;
        if (!ok(w) || !ok(h)) throw new HttpError(400, 'resolution_invalid');
        Object.assign(patch, { width: Math.min(w, h), height: Math.max(w, h) });
      }
      if (b.bleMac !== undefined) {
        const mac = b.bleMac ? normalizeMac(b.bleMac) : null;
        if (b.bleMac && !mac) throw new HttpError(400, 'ble_mac_invalid');
        patch.bleMac = mac;
      }
      if (typeof b.bleAutoWake === 'boolean') patch.bleAutoWake = b.bleAutoWake;
      // A size the panel part number gives is detected: it stays, like a resolution the device reports.
      if (b.diagonal !== undefined && diagonalFromPart(frame.model) == null) {
        const d = b.diagonal === null ? null : Number(b.diagonal);
        if (d !== null && !(d >= 4 && d <= 60)) throw new HttpError(400, 'diagonal_invalid');
        patch.diagonal = d === null ? null : Math.round(d * 10) / 10;
        // A new size brings its resolution along, unless the device reports its own or it was typed in.
        // Saving the same size again (with the frame's look) leaves a hand-set resolution alone.
        const res = !byHand && patch.diagonal !== frame.diagonal ? resolutionForSize(frame, patch.diagonal) : null;
        if (res) Object.assign(patch, res);
      }
      if (b.appearance) {
        const a = b.appearance;
        const next: FrameAppearance = { ...frame.appearance };
        if (typeof a.mat === 'boolean') next.mat = a.mat;
        if (FRAME_COLORS.includes(a.color as never)) next.color = a.color;
        if (FRAME_STYLES.includes(a.style as never)) next.style = a.style;
        patch.appearance = next;
      }
      if (Object.keys(patch).length) db.update(schema.frames).set(patch).where(eq(schema.frames.id, id)).run();
      const updated = getFrame(db, id);
      // The welcome picture is drawn for one orientation and resolution: redraw it so the Canvas
      // isn't left showing a sideways or wrongly sized one. In the background, as waking it can take a while.
      const turned =
        updated.orientation !== frame.orientation ||
        (updated.orientation === 'landscape' && updated.rotate !== frame.rotate) ||
        updated.width !== frame.width ||
        updated.height !== frame.height;
      if (turned && frame.welcomeShown && !frame.currentImageId && !frame.pendingImageId) {
        requeueWelcome(ctx, updated, qrUrl(db, req)).catch((err) => req.log.warn({ err, frame: id }, 'welcome resend failed'));
      }
      // A weather report on it is made again for the new panel.
      if (turned && !frame.pendingImageId) remakeForResize(ctx, id);
      return publicFrame(ctx, updated);
    },
  );

  app.delete<{ Params: { id: string } }>('/api/frames/:id', async (req) => {
    const id = +req.params.id;
    db.delete(schema.assignments).where(eq(schema.assignments.frameId, id)).run();
    db.delete(schema.history).where(eq(schema.history.frameId, id)).run();
    db.delete(schema.frames).where(eq(schema.frames.id, id)).run();
    return { ok: true };
  });

  // Whether the hub itself can wake frames over Bluetooth; ?refresh=1 re-probes BlueZ.
  app.get<{ Querystring: { refresh?: string } }>('/api/ble/status', async (req) => bleStatus(!!req.query.refresh));

  app.post<{ Params: { id: string } }>('/api/frames/:id/refresh', async (req) => refreshFrame(ctx, getFrame(db, +req.params.id), 8000));

  app.post<{ Params: { id: string; action: (typeof ACTIONS)[number] } }>('/api/frames/:id/actions/:action', async (req) => {
    const frame = getFrame(db, +req.params.id);
    const driver = driverFor(db, frame);
    ctx.log.info({ frame: frame.id }, `action "${req.params.action}" on ${frame.name}`);
    const device = (a: DeviceAction) => {
      const cap = a === 'next' ? 'deviceNext' : a;
      if (!driver.action || !driver.capabilities[cap]) throw new HttpError(400, 'unsupported_for_kind');
      return driver.action(a);
    };
    // Asleep and auto-wake on: wake over Bluetooth and retry once. Still no answer: it is asleep
    // (the UI then offers Wake instead of Sleep).
    const awake = <T>(fn: () => Promise<T>) =>
      withWake(ctx, frame, fn).catch((err) => {
        if (err instanceof DeviceError && err.offline) markOnline(db, frame.id, false);
        throw err;
      });
    switch (req.params.action) {
      case 'wake':
        await wakeFrame(ctx, frame);
        return { ok: true };
      case 'next': {
        // With a schedule, "Next" is a manual trigger of it: the next image of its playlist,
        // and the schedule carries on from now. Without one, the Canvas moves on in its own gallery.
        const a = getAssignment(db, frame.id);
        if (!a?.enabled) {
          await awake(() => device('next'));
          break;
        }
        await prepareCollection(ctx, a.collectionId);
        const imageId = chooseNextImage(db, frame, a);
        const playlist = db.select({ name: schema.collections.name }).from(schema.collections).where(eq(schema.collections.id, a.collectionId)).get()?.name;
        if (!imageId) throw new HttpError(409, 'playlist_empty', { name: playlist ?? '' });
        const { method } = await displayImage(ctx, frame.id, imageId, assignmentOptions(db, a));
        ctx.log.info({ frame: frame.id, imageId, playlist, method }, `manual schedule trigger on ${frame.name}`);
        const now = new Date();
        db.update(schema.assignments)
          .set({ lastChange: now.getTime(), nextChange: nextRun(a.schedule, now, a)?.getTime() ?? null })
          .where(eq(schema.assignments.id, a.id))
          .run();
        return { ok: true, playlist, queued: method === 'queued' };
      }
      case 'sleep':
        // No answer means it is already asleep, which is what was asked.
        await device('sleep').catch((err) => {
          if (!(err instanceof DeviceError && err.offline)) throw err;
        });
        markOnline(db, frame.id, false);
        return { ok: true };
      case 'reboot':
        await awake(() => device(DEVICE_ACTIONS.reboot));
        break;
      case 'clear': {
        // "Limpiar" = back to the welcome picture; delivered on next wake if the Canvas is asleep.
        db.update(schema.frames).set({ pendingImageId: null, pendingOpts: null }).where(eq(schema.frames.id, frame.id)).run();
        const { queued } = await requeueWelcome(ctx, frame, qrUrl(db, req));
        return queued ? { ok: true, queued } : { ok: true };
      }
      case 'whistle':
        await awake(() => device(DEVICE_ACTIONS.whistle));
        break;
      default:
        throw new HttpError(400, 'unknown_action');
    }
    markOnline(db, frame.id, true);
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: { name?: string; sleep_duration?: number; max_idle?: number; idx_wake_sens?: number } }>(
    '/api/frames/:id/device-settings',
    async (req) => {
      const id = +req.params.id;
      const frame = getFrame(db, id);
      const c = bloomin8(frame);
      await withWake(ctx, frame, () => c.updateSettings(req.body ?? {}));
      if (req.body?.name) db.update(schema.frames).set({ name: req.body.name }).where(eq(schema.frames.id, id)).run();
      return refreshFrame(ctx, getFrame(db, id));
    },
  );

  app.post<{ Params: { id: string }; Body: { imageId: number } & DisplayOptions }>('/api/frames/:id/display', async (req) => {
    const { imageId, ...opts } = req.body;
    return displayImage(ctx, +req.params.id, imageId, opts);
  });

  app.get<{ Params: { id: string } }>('/api/frames/:id/history', async (req) =>
    db
      .select({
        id: schema.history.id,
        imageId: schema.history.imageId,
        shownAt: schema.history.shownAt,
        method: schema.history.method,
        success: schema.history.success,
        battery: schema.history.battery,
      })
      .from(schema.history)
      .where(eq(schema.history.frameId, +req.params.id))
      .orderBy(desc(schema.history.shownAt))
      .limit(60)
      .all(),
  );

  // --- On-device galleries & playlists -------------------------------------------------
  app.get<{ Params: { id: string } }>('/api/frames/:id/galleries', async (req) => {
    const c = client(+req.params.id);
    const list = (await c.galleryList()) ?? [];
    const galleries = await Promise.all(
      list.map(async (g) => {
        const content = await c.gallery(g.name, 0, 200).catch(() => null);
        return { name: g.name, total: content?.total ?? 0, images: content?.data ?? [] };
      }),
    );
    // Which of these files this hub put there, to show their thumbnails.
    const own = await ownImageIds(db, galleries.flatMap((g) => g.images.map((i) => i.name)));
    return galleries.map((g) => ({ ...g, images: g.images.map((i) => ({ ...i, imageId: own.get(i.name) ?? null })) }));
  });
  app.delete<{ Params: { id: string; name: string } }>('/api/frames/:id/galleries/:name', async (req) => {
    await client(+req.params.id).deleteGallery(req.params.name);
    return { ok: true };
  });
  app.post<{ Params: { id: string; name: string }; Body: { image: string } }>('/api/frames/:id/galleries/:name/delete-image', async (req) => {
    await client(+req.params.id).deleteImage(req.body.image, req.params.name);
    return { ok: true };
  });
  app.post<{ Params: { id: string }; Body: { gallery?: string; image?: string; playlist?: string; duration?: number } }>(
    '/api/frames/:id/play',
    async (req) => {
      const b = req.body ?? {};
      const c = client(+req.params.id);
      if (b.playlist) await c.show({ play_type: 2, playlist: b.playlist });
      else if (b.image && b.gallery) await c.show({ play_type: 0, image: `/gallerys/${b.gallery}/${b.image}` });
      else if (b.gallery) await c.show({ play_type: 1, gallery: b.gallery, duration: b.duration ?? 3600 });
      else throw new HttpError(400, 'play_target_missing');
      return { ok: true };
    },
  );
  app.get<{ Params: { id: string } }>('/api/frames/:id/playlists', async (req) => {
    const c = client(+req.params.id);
    const list = (await c.playlistList()) ?? [];
    return Promise.all(list.map((p) => c.playlist(p.name).catch(() => ({ name: p.name, type: 'duration', list: [] }) as Playlist)));
  });
  app.put<{ Params: { id: string }; Body: Playlist }>('/api/frames/:id/playlists', async (req) => {
    await client(+req.params.id).putPlaylist(req.body);
    return { ok: true };
  });
  app.delete<{ Params: { id: string; name: string } }>('/api/frames/:id/playlists/:name', async (req) => {
    await client(+req.params.id).deletePlaylist(req.params.name);
    return { ok: true };
  });

  // --- Upstream pull mode ----------------------------------------------------------------
  app.post<{ Params: { id: string }; Body: { enabled: boolean; localUrl?: string; pullSchedule?: unknown } }>(
    '/api/frames/:id/pull',
    async (req) => {
      const frame = getFrame(db, +req.params.id);
      const c = bloomin8(frame);
      if (req.body.enabled) {
        const url = (req.body.localUrl || detectLocalUrl(db, req).url).replace(/\/+$/, '');
        if (!/^https?:\/\//.test(url)) throw new HttpError(400, 'public_url_missing');
        if (/localhost|127\.0\.0\.1/.test(url)) throw new HttpError(400, 'public_url_localhost');
        if (!localUrlSetting(db)) setSetting(db, 'localUrl', url);
        await c.whistle().catch(() => {});
        await c.setPullSettings({
          upstream_on: true,
          upstream_url: url,
          token: frame.upstreamToken,
          cron_time: new Date(Date.now() + 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
        });
        db.update(schema.frames)
          .set({ mode: 'pull', ...(req.body.pullSchedule !== undefined ? { pullSchedule: parseSchedule(req.body.pullSchedule) } : {}), nextWake: Date.now() + 60_000 })
          .where(eq(schema.frames.id, frame.id))
          .run();
      } else {
        await c.setPullSettings({ upstream_on: false, upstream_url: '', token: frame.upstreamToken });
        db.update(schema.frames).set({ mode: 'push', nextWake: null }).where(eq(schema.frames.id, frame.id)).run();
      }
      markOnline(db, frame.id, true);
      return getFrame(db, frame.id);
    },
  );

  app.get<{ Params: { id: string } }>('/api/frames/:id/pull', async (req) => client(+req.params.id).pullSettings());
}
