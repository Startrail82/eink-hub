import { eq } from 'drizzle-orm';
import { schema } from '../db/index.js';
import type { DisplayOptions, Frame } from '../db/schema.js';
import { prepareCollection } from './collections.js';
import type { Ctx } from './context.js';
import { assignmentOptions, chooseNextImage, getAssignments, latestDue, nextAssignment, renderWelcomeFor } from './display.js';
import { getImage, renderFor, type Rendered } from './images.js';
import { firstRun, isDue, nextRun } from './schedule.js';
import { inWindow } from './selection.js';
import { checkBattery } from './battery-alert.js';
import { recordBattery } from './stats.js';
import { recordServiceError } from './servicelog.js';
import { resumeExpiredPlans } from './pause.js';

export interface PullRequest {
  /** URL encoded in the welcome picture's QR code. */
  qrUrl: string;
  pullId?: string | null;
  battery?: number | null;
  /** Anything else the frame told us about itself (device id, resolution…). */
  seen?: Partial<Frame>;
  now?: Date;
}

export interface PullResult {
  /** What to show now; null when there is nothing new. */
  rendered: Rendered | null;
  imageId: number | null;
  /** When the frame should come back: the next scheduled change, or its pull schedule. */
  next: Date;
}

/**
 * The decision every pull protocol shares (BLOOMIN8 Schedule Pull, Open Frame, TRMNL):
 * queued photo > welcome picture (first contact / "Clear") > scheduled rotation > nothing.
 * Records the visit, the battery and the history row; the caller only formats the answer.
 */
export async function servePull(ctx: Ctx, frame: Frame, req: PullRequest): Promise<PullResult> {
  const now = req.now ?? new Date();
  const battery = req.battery != null && Number.isFinite(req.battery) ? Math.round(req.battery) : null;
  ctx.db
    .update(schema.frames)
    .set({ online: true, lastSeen: now.getTime(), ...(battery !== null ? { battery } : {}), ...req.seen })
    .where(eq(schema.frames.id, frame.id))
    .run();
  if (battery !== null) {
    recordBattery(ctx.db, frame.id, battery);
    checkBattery(ctx.db, frame.id, battery);
  }
  frame = { ...frame, ...req.seen };
  // Schedules paused until now start again before the decision below.
  resumeExpiredPlans(ctx.db, now);

  // Every enabled schedule of the Canvas runs on its own: the one that is due serves the picture,
  // and the Canvas wakes again at the earliest change of any of them.
  const plans = getAssignments(ctx.db, frame.id).filter((p) => p.enabled);
  const welcome = !frame.pendingImageId && !frame.welcomeShown;
  // A browser checks again right at the next change, so it changes on time. Ten minutes early (as
  // for a frame on a battery) would change before a picture made ahead of the change is ready.
  const early = frame.kind === 'virtual' ? VIRTUAL_EARLY_MS : undefined;
  // A wake before the scheduled change (button press, reboot) only delivers queued photos.
  const dueOne = welcome ? undefined : latestDue(plans, now, early);
  const active = dueOne ?? nextAssignment(plans);
  let imageId: number | null = null;
  let opts: DisplayOptions = assignmentOptions(ctx.db, active);

  if (frame.pendingImageId) {
    imageId = frame.pendingImageId;
    opts = frame.pendingOpts ?? opts;
  } else if (dueOne) {
    await prepareCollection(ctx, dueOne.collectionId).catch((err) => ctx.log.warn({ err }, 'collection refresh failed'));
    imageId = chooseNextImage(ctx.db, frame, dueOne);
  }

  let next: Date | null = null;
  for (const p of plans) {
    const served = p.id === dueOne?.id;
    // Also due, but older than the one served: skipped, as the push scheduler does, so its
    // stale picture does not replace this one on the next wake.
    const skipped = !!dueOne && !served && isDue(p.nextChange, now, p.schedule, p, early);
    let t: Date | null = served || skipped || p.nextChange == null ? nextRun(p.schedule, now, p) : new Date(p.nextChange);
    // A rotation that was due but deferred (welcome shown instead) restarts from now.
    if (t && t <= now) t = firstRun(p.schedule, now, p);
    if (served || skipped) ctx.db.update(schema.assignments).set({ nextChange: t?.getTime() ?? null }).where(eq(schema.assignments.id, p.id)).run();
    if (t && (!next || t < next)) next = t;
  }
  if (!plans.length) next = nextRun(frame.pullSchedule, now);
  // A schedule paused until a set time (the Canvas paused for a while): back for its first change after that.
  for (const p of getAssignments(ctx.db, frame.id)) {
    if (p.enabled || p.pausedUntil == null || p.pausedUntil <= now.getTime()) continue;
    const t = firstRun(p.schedule, new Date(p.pausedUntil), p);
    if (t && (!next || t < next)) next = t;
  }
  next ??= new Date(now.getTime() + 24 * 3600_000);
  ctx.db.update(schema.frames).set({ nextWake: next.getTime() }).where(eq(schema.frames.id, frame.id)).run();

  if (welcome) {
    const r = await renderWelcomeFor(ctx.db, frame, req.qrUrl);
    ctx.db.update(schema.frames).set({ welcomeShown: true, currentImageId: null, currentRender: r.hash }).where(eq(schema.frames.id, frame.id)).run();
    return { rendered: r, imageId: null, next };
  }
  if (!imageId) return { rendered: null, imageId: null, next };

  try {
    const rendered = await renderFor(ctx, getImage(ctx.db, imageId), frame, opts);
    // The very picture on screen (a weather report not made again since): the change is done, nothing to send.
    if (dueOne && !frame.pendingImageId && rendered.hash === frame.currentRender) {
      ctx.db.update(schema.assignments).set({ lastChange: now.getTime() }).where(eq(schema.assignments.id, dueOne.id)).run();
      return { rendered: null, imageId: null, next };
    }
    ctx.db
      .insert(schema.history)
      .values({ frameId: frame.id, imageId, shownAt: now.getTime(), method: 'pull', pullId: req.pullId ?? null, battery })
      .run();
    ctx.db.update(schema.frames).set({ pendingImageId: null, pendingOpts: null, welcomeShown: true }).where(eq(schema.frames.id, frame.id)).run();
    if (dueOne) ctx.db.update(schema.assignments).set({ lastChange: now.getTime() }).where(eq(schema.assignments.id, dueOne.id)).run();
    ctx.log.info({ frame: frame.id, imageId, pullId: req.pullId }, `pull: image served to ${frame.name}`);
    return { rendered, imageId, next };
  } catch (err) {
    ctx.log.error({ err, frame: frame.id, imageId }, 'pull render failed');
    recordServiceError(ctx.db, err, { action: 'pull', frameId: frame.id });
    return { rendered: null, imageId: null, next };
  }
}

export const DEFAULT_MAX_POLL_MINUTES = 60;
const MIN_POLL_S = 60;
/** A browser has no battery: it checks often, so a photo sent by hand shows up within seconds. */
const VIRTUAL_MAX_POLL_S = 30;
const VIRTUAL_MIN_POLL_S = 10;
/** How early a virtual Canvas's change counts as due: no more than the shortest gap between its checks. */
export const VIRTUAL_EARLY_MS = VIRTUAL_MIN_POLL_S * 1000;

/**
 * Seconds a DIY frame should sleep: until the next change, but never longer than its maximum
 * so photos sent by hand don't wait for tomorrow's rotation. Outside the schedule's active
 * hours it sleeps right through to the next change (nights cost nothing).
 */
export function pollSeconds(ctx: Ctx, frame: Frame, next: Date, now = new Date()): number {
  const untilNext = Math.round((next.getTime() - now.getTime()) / 1000);
  // Quiet only when every schedule is outside its active hours.
  const plans = getAssignments(ctx.db, frame.id).filter((p) => p.enabled);
  const quiet = plans.length > 0 && plans.every((a) => a.activeFrom && a.activeTo && !inWindow(now, a.activeFrom, a.activeTo));
  const virtual = frame.kind === 'virtual';
  const max = frame.config?.maxPollMinutes ? frame.config.maxPollMinutes * 60 : virtual ? VIRTUAL_MAX_POLL_S : DEFAULT_MAX_POLL_MINUTES * 60;
  return Math.max(virtual ? VIRTUAL_MIN_POLL_S : MIN_POLL_S, quiet ? untilNext : Math.min(untilNext, max));
}
