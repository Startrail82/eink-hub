import { asc, desc, eq } from 'drizzle-orm';
import { schema, type DB } from '../db/index.js';
import type { Assignment, DisplayOptions, Frame, Image } from '../db/schema.js';
import { DeviceError } from '../device/client.js';
import { driverFor, renderTarget } from '../device/drivers/index.js';
import { HttpError, qrUrl, type Ctx } from './context.js';
import { getImage, renderFor, type Rendered } from './images.js';
import { renderWelcome } from '../imaging/welcome.js';
import { convertRender, formatExt } from '../imaging/pipeline.js';
import { config } from '../config.js';
import { hubLang, tr } from '../i18n.js';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isDue } from './schedule.js';
import { matchOrientation, pickFresh, pickNext } from './selection.js';
import { fillOf } from './sources/index.js';
import { checkBattery } from './battery-alert.js';
import { recordBattery } from './stats.js';
import { withWake } from './wake.js';

export { HUB_GALLERY, infoToFrame } from '../device/drivers/bloomin8.js';

export function getFrame(db: DB, id: number): Frame {
  const f = db.select().from(schema.frames).where(eq(schema.frames.id, id)).get();
  if (!f) throw new HttpError(404, 'canvas_not_found', { id });
  return f;
}

/** Every schedule of a Canvas, oldest first. */
export function getAssignments(db: DB, frameId: number): Assignment[] {
  return db.select().from(schema.assignments).where(eq(schema.assignments.frameId, frameId)).orderBy(asc(schema.assignments.id)).all();
}

/**
 * The schedule that changes the picture next: the enabled one with the earliest change
 * (one without a time yet counts as right now). Falls back to the first, paused or not.
 */
export function nextAssignment(list: Assignment[]): Assignment | undefined {
  const enabled = list.filter((a) => a.enabled);
  return [...enabled].sort((x, y) => (x.nextChange ?? 0) - (y.nextChange ?? 0))[0] ?? list[0];
}

export function getAssignment(db: DB, frameId: number): Assignment | undefined {
  return nextAssignment(getAssignments(db, frameId));
}

/**
 * The Canvas's original (oldest) schedule. The one-schedule endpoints write to this one: unlike
 * the one that changes next, it stays the same between calls.
 */
export function firstAssignment(db: DB, frameId: number): Assignment | undefined {
  return getAssignments(db, frameId)[0];
}

export function getAssignmentById(db: DB, id: number): Assignment {
  const a = db.select().from(schema.assignments).where(eq(schema.assignments.id, id)).get();
  if (!a) throw new HttpError(404, 'assignment_not_found', { id });
  return a;
}

/**
 * Of the schedules that are due, the one that was due most recently. A frame that slept through
 * the 07:00 change and wakes at 12:00 should show the 12:00 picture, not the stale 07:00 one.
 */
export function latestDue<T extends Assignment>(plans: T[], now: Date, early?: number): T | undefined {
  const due = plans.filter((a) => a.enabled && isDue(a.nextChange, now, a.schedule, a, early));
  return due.reduce<T | undefined>((best, a) => (!best || (a.nextChange ?? now.getTime()) > (best.nextChange ?? now.getTime()) ? a : best), undefined);
}

/** The enabled schedule of a Canvas whose change is due now, if any. */
export function dueAssignment(db: DB, frameId: number, now = new Date()): Assignment | undefined {
  return latestDue(getAssignments(db, frameId), now);
}

export function markOnline(db: DB, frameId: number, online: boolean, extra: Partial<Frame> = {}) {
  if (typeof extra.battery === 'number') recordBattery(db, frameId, extra.battery);
  db.update(schema.frames)
    .set({ online, ...(online ? { lastSeen: Date.now() } : {}), ...extra })
    .where(eq(schema.frames.id, frameId))
    .run();
  if (typeof extra.battery === 'number') checkBattery(db, frameId, extra.battery);
}

export function assignmentOptions(db: DB, a?: Assignment): DisplayOptions {
  if (!a) return {};
  const c = db.select({ type: schema.collections.type }).from(schema.collections).where(eq(schema.collections.id, a.collectionId)).get();
  return {
    fit: a.fit,
    bg: a.bg,
    showDate: a.showDate,
    showLocation: a.showLocation,
    hideHomeCountry: a.hideHomeCountry,
    weather: a.showWeather ?? null,
    showText: a.showText,
    ...(c?.type === 'immich_memories' ? { memories: true } : {}),
  };
}

/** Pick the next image of the frame's assigned collection, avoiding recent repeats. */
export function chooseNextImage(db: DB, frame: Frame, a: Assignment): number | null {
  const cands = db
    .select({ id: schema.images.id, position: schema.collectionItems.position, takenAt: schema.images.takenAt, createdAt: schema.images.createdAt, width: schema.images.width, height: schema.images.height })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(eq(schema.collectionItems.collectionId, a.collectionId))
    .all();
  const recent = db
    .select({ imageId: schema.history.imageId })
    .from(schema.history)
    .where(eq(schema.history.frameId, frame.id))
    .orderBy(desc(schema.history.shownAt))
    .limit(500)
    .all()
    .map((r) => r.imageId);
  const type = db.select({ type: schema.collections.type }).from(schema.collections).where(eq(schema.collections.id, a.collectionId)).get()?.type;
  const fill = type ? fillOf(type) : undefined;
  if (fill?.latestOnly) return cands.reduce<(typeof cands)[number] | null>((best, c) => (!best || c.id > best.id ? c : best), null)?.id ?? null;
  // Generated pictures (AI, weather) are made for the Canvas's own orientation, so only the others are matched.
  if (fill?.generated) return pickFresh(cands, recent);
  const pool = a.matchOrientation ? matchOrientation(cands, frame.orientation) : cands;
  // A source whose newest picture is the one to see (the picture of the day) ignores the schedule's order:
  // the last one added, which in random mode may be of an older day.
  if (fill?.showsNewest) return pickFresh(pool, recent, Math.random, 'added');
  return pickNext(pool, recent, a.orderMode);
}

/** Put a picture on screen now (frame must be awake, or behind a cloud that queues it). */
export async function pushImage(ctx: Ctx, frame: Frame, img: Image, opts: DisplayOptions) {
  const rendered = await renderFor(ctx, img, frame, opts);
  const driver = driverFor(ctx.db, frame, ctx.log);
  await driver.show!(rendered);
  // A cloud only says it took the order; pollStatus confirms once the frame shows it.
  const success = driver.wakeModel === 'cloud' ? null : true;
  ctx.db.insert(schema.history).values({ frameId: frame.id, imageId: img.id, shownAt: Date.now(), method: 'push', success }).run();
  markOnline(ctx.db, frame.id, true, {
    currentImageId: img.id,
    currentRender: rendered.hash,
    welcomeShown: true,
    pendingImageId: null,
    pendingOpts: null,
  });
  ctx.log.info({ frame: frame.id, imageId: img.id }, `image pushed to ${frame.name}`);
}

/** The welcome picture (logo, name, QR to the hub) for this Canvas, cached like any render. */
export async function renderWelcomeFor(db: DB, frame: Frame, hubUrl: string): Promise<Rendered> {
  const landscape = frame.orientation === 'landscape';
  const lang = hubLang(db);
  const params = {
    // v4: bigger logo, smaller QR and even margins in both orientations. v5: Manrope.
    v: 5,
    welcome: true,
    width: frame.width,
    height: frame.height,
    landscape,
    rotate: frame.rotate,
    name: frame.name,
    url: hubUrl,
    scanText: tr(lang, 'welcome_scan'),
    configureText: tr(lang, 'welcome_configure'),
  };
  const target = renderTarget(frame);
  const ext = formatExt(target.format);
  // Format only when not the default, so existing JPEG renders keep their hash.
  const rotate = target.rotateBuffer ? frame.rotate : 0;
  const keyed = { ...params, rotate, ...(ext === 'jpg' && !target.format.palette ? {} : { format: target.format }) };
  const hash = crypto.createHash('sha1').update(JSON.stringify(keyed)).digest('hex');
  const file = path.join(config.cacheDir, `${hash}.${ext}`);
  const deviceName = `welcome_${hash.slice(0, 10)}_${landscape ? 'L' : 'P'}.${ext}`;
  let buf: Buffer;
  try {
    buf = await fs.readFile(file);
  } catch {
    buf = await convertRender(await renderWelcome({ ...params, rotate }), target.format);
    await fs.writeFile(file, buf);
  }
  return { hash, file, deviceName, buf, ext };
}

/** Upload + show the welcome picture (frame must be awake). */
export async function pushWelcome(ctx: Ctx, frame: Frame, hubUrl: string) {
  const r = await renderWelcomeFor(ctx.db, frame, hubUrl);
  await driverFor(ctx.db, frame, ctx.log).show!(r);
  markOnline(ctx.db, frame.id, true, { welcomeShown: true, currentImageId: null, currentRender: r.hash });
  ctx.log.info({ frame: frame.id }, `welcome picture shown on ${frame.name}`);
}

/**
 * Put the welcome picture back on screen: now if the frame is reachable (waking it if
 * auto-wake is on), else on its next wake or poll.
 */
export async function requeueWelcome(ctx: Ctx, frame: Frame, hubUrl: string): Promise<{ queued: boolean }> {
  ctx.db.update(schema.frames).set({ welcomeShown: false }).where(eq(schema.frames.id, frame.id)).run();
  const driver = driverFor(ctx.db, frame);
  if (!driver.capabilities.push) {
    driver.nudge?.().catch(() => {});
    return { queued: true };
  }
  try {
    await withWake(ctx, frame, () => pushWelcome(ctx, frame, hubUrl));
    return { queued: false };
  } catch (err) {
    if (!(err instanceof DeviceError && err.offline)) throw err;
    markOnline(ctx.db, frame.id, false);
    return { queued: true };
  }
}

const delivering = new Map<number, Promise<boolean>>();

/**
 * Hand an awake frame what is waiting for it (queued photo, else the welcome picture).
 * Called whenever the hub finds it awake, so a Canvas woken from elsewhere (phone, button,
 * Bluetooth) gets it straight away instead of on the next scheduler tick. A Canvas in pull mode
 * only calls /eink_pull at its cron time, not on these wakes, so it is pushed to as well, as
 * displayImage does when it is awake. One delivery per frame at a time.
 * `run` wraps the device call (the scheduler passes its auto-wake). True when something was sent.
 */
export function deliverQueued(ctx: Ctx, frame: Frame, run = (fn: () => Promise<void>) => fn()): Promise<boolean> {
  const busy = delivering.get(frame.id);
  if (busy) return busy;
  if (!driverFor(ctx.db, frame).capabilities.push) return Promise.resolve(false);
  const p = (async () => {
    // Re-read: another delivery may just have emptied the queue.
    const f = getFrame(ctx.db, frame.id);
    if (!f.welcomeShown) await run(() => pushWelcome(ctx, f, qrUrl(ctx.db)));
    else if (f.pendingImageId) {
      const img = getImage(ctx.db, f.pendingImageId);
      await run(() => pushImage(ctx, f, img, f.pendingOpts ?? {}));
    } else return false;
    return true;
  })().finally(() => delivering.delete(frame.id));
  delivering.set(frame.id, p);
  return p;
}

/**
 * Show an image now if the frame is reachable (waking it over Bluetooth if auto-wake is on);
 * otherwise queue it so the next pull (or the scheduler's next push retry) delivers it.
 */
export async function displayImage(ctx: Ctx, frameId: number, imageId: number, opts: DisplayOptions) {
  const frame = getFrame(ctx.db, frameId);
  const img = getImage(ctx.db, imageId);
  const driver = driverFor(ctx.db, frame);
  const queue = async (offline: boolean) => {
    ctx.db
      .update(schema.frames)
      .set({ pendingImageId: img.id, pendingOpts: opts, ...(offline ? { online: false } : {}) })
      .where(eq(schema.frames.id, frame.id))
      .run();
    // Pre-render so the pull response is instant.
    await renderFor(ctx, img, frame, opts).catch(() => {});
    return { method: 'queued' as const };
  };
  // Pull-only frames (DIY): it goes out on the next poll, sooner if the frame can be poked.
  if (!driver.capabilities.push) {
    const result = await queue(false);
    driver.nudge?.().catch((err) => ctx.log.debug({ err, frame: frame.id }, 'notify failed'));
    return result;
  }
  try {
    await withWake(ctx, frame, () => pushImage(ctx, frame, img, opts));
    return { method: 'push' as const };
  } catch (err) {
    if (!(err instanceof DeviceError && err.offline)) throw err;
    return queue(true);
  }
}
