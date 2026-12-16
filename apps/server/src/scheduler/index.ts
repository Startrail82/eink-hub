import { Cron } from 'croner';
import { eq } from 'drizzle-orm';
import { schema } from '../db/index.js';
import { DeviceError } from '../device/client.js';
import { describeKind } from '../device/drivers/index.js';
import { purgeSessions } from '../auth/index.js';
import { sourceEnabled, sources, typeEnabled } from '../lib/sources/index.js';
import { needsSync, prepareCollection, syncCollection } from '../lib/collections.js';
import type { Ctx } from '../lib/context.js';
import { assignmentOptions, chooseNextImage, deliverQueued, dueAssignment, getAssignments, markOnline, pushImage } from '../lib/display.js';
import { fillImmichSizes, getImage, renderFor } from '../lib/images.js';
import { isDue, nextRun } from '../lib/schedule.js';
import { pruneBatterySamples } from '../lib/stats.js';
import { withWake } from '../lib/wake.js';
import { resumeExpiredPlans } from '../lib/pause.js';
import { refreshFrame } from '../routes/frames.js';
import { recordServiceError } from '../lib/servicelog.js';

/**
 * Push-mode rotation + housekeeping. Pull-mode frames are driven by their own wake-ups
 * (see upstream/routes.ts); we never poll them since they are asleep.
 */
export async function tick(ctx: Ctx, now = new Date()) {
  // Schedules paused until now resume (a pull frame's too). One that would clash stays paused: say so in the log.
  const { kept } = resumeExpiredPlans(ctx.db, now);
  if (kept.length) ctx.log.warn({ assignments: kept }, 'paused schedules not resumed: they would change at the same minute as another');
  const frames = ctx.db.select().from(schema.frames).where(eq(schema.frames.mode, 'push')).all();
  for (const frame of frames) {
    if (!describeKind(frame).capabilities.push) continue;
    // Only when there is something to send; never just to poll (battery).
    const awake = (fn: () => Promise<void>) => withWake(ctx, frame, fn, { background: true });
    try {
      if (!frame.welcomeShown || frame.pendingImageId) {
        await deliverQueued(ctx, frame, awake);
        continue;
      }
      // Each schedule of the Canvas runs on its own; one that is due now changes the picture.
      const a = dueAssignment(ctx.db, frame.id, now);
      if (!a) continue;
      await prepareCollection(ctx, a.collectionId);
      const imageId = chooseNextImage(ctx.db, frame, a);
      if (!imageId) {
        // Nothing to show (empty playlist): move this schedule on, or it would stay the due one
        // on every tick and keep the other schedules of the Canvas from ever running.
        ctx.db.update(schema.assignments).set({ nextChange: nextRun(a.schedule, now, a)?.getTime() ?? null }).where(eq(schema.assignments.id, a.id)).run();
        continue;
      }
      const img = getImage(ctx.db, imageId);
      const opts = assignmentOptions(ctx.db, a);
      // The very picture on screen (a weather report not made again since): don't wake the frame for it.
      const same = !!frame.currentRender && (await renderFor(ctx, img, frame, opts)).hash === frame.currentRender;
      if (!same) await awake(() => pushImage(ctx, frame, img, opts));
      ctx.db
        .update(schema.assignments)
        .set({ lastChange: now.getTime(), nextChange: nextRun(a.schedule, now, a)?.getTime() ?? null })
        .where(eq(schema.assignments.id, a.id))
        .run();
      // A schedule that was also due but older is skipped: its picture would only replace this one a minute later.
      for (const o of getAssignments(ctx.db, frame.id)) {
        if (o.id === a.id || !o.enabled || !isDue(o.nextChange, now, o.schedule, o)) continue;
        ctx.db.update(schema.assignments).set({ nextChange: nextRun(o.schedule, now, o)?.getTime() ?? null }).where(eq(schema.assignments.id, o.id)).run();
      }
    } catch (err) {
      if (err instanceof DeviceError && err.offline) markOnline(ctx.db, frame.id, false);
      else ctx.log.warn({ err, frame: frame.id }, 'push rotation failed');
      recordServiceError(ctx.db, err, { action: 'schedule', frameId: frame.id });
    }
  }
}

export async function housekeeping(ctx: Ctx) {
  for (const c of ctx.db.select().from(schema.collections).all()) {
    if (typeEnabled(ctx.db, c.type) && needsSync(c)) await syncCollection(ctx, c);
  }
  // Photos imported by bare id before sizes were looked up: a few hundred small JSON requests at most.
  await fillImmichSizes(ctx, { max: 200 });
  purgeSessions(ctx.db);
  pruneBatterySamples(ctx.db);
}

/** Cloud frames are asked less often: every call counts against the account's daily quota. */
const CLOUD_POLL_MS = 30 * 60_000;
const lastCloudPoll = new Map<number, number>();

export async function pollStatus(ctx: Ctx, now = Date.now()) {
  const frames = ctx.db.select().from(schema.frames).where(eq(schema.frames.mode, 'push')).all();
  const due = frames.filter((f) => {
    if (describeKind(f).wakeModel !== 'cloud') return true;
    if (now - (lastCloudPoll.get(f.id) ?? 0) < CLOUD_POLL_MS) return false;
    lastCloudPoll.set(f.id, now);
    return true;
  });
  await Promise.all(due.map((f) => refreshFrame(ctx, f, 4000)));
}

export function startScheduler(ctx: Ctx) {
  const guard = (name: string, fn: () => Promise<void>) => async () => {
    try {
      await fn();
    } catch (err) {
      ctx.log.error({ err }, `scheduler ${name} failed`);
    }
  };
  // `protect` skips a run while the previous one is still going.
  const jobs = [
    new Cron('* * * * *', { protect: true }, guard('tick', () => tick(ctx))),
    // Making pictures can take minutes, so each source has its own job and never holds up a frame change or another source.
    ...sources()
      .filter((src) => src.fill?.pregenerate)
      .map((src) => new Cron('* * * * *', { protect: true }, guard(src.id, async () => (sourceEnabled(ctx.db, src.id) ? src.fill!.pregenerate!(ctx) : undefined)))),
    new Cron('*/5 * * * *', { protect: true }, guard('status', () => pollStatus(ctx))),
    new Cron('*/15 * * * *', { protect: true }, guard('housekeeping', () => housekeeping(ctx))),
  ];
  setTimeout(guard('housekeeping', () => housekeeping(ctx)), 5000);
  return () => jobs.forEach((j) => j.stop());
}
