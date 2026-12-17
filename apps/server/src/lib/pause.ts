import { and, asc, eq, gt, inArray, isNotNull, lte, type SQL } from 'drizzle-orm';
import { schema, type DB } from '../db/index.js';
import type { Assignment } from '../db/schema.js';
import { HttpError } from './context.js';
import { checkSchedule } from './plan.js';
import { firstRun } from './schedule.js';

/**
 * Pausing (#91) lives on the schedules: a paused schedule (`enabled` false) makes no changes
 * and a frame that pulls is not woken for it; photos sent by hand still show.
 *
 * - `pausedUntil`: it resumes by itself at that time. Null: it stays paused until resumed.
 * - `pausedWithCanvas`: it was paused by pausing its Canvas (or its own pause for a while joined it),
 *   so resuming the Canvas resumes it. One paused on its own with no end (an alternative kept
 *   aside, say) is left alone by the Canvas.
 *
 * A schedule therefore looks the same however it was paused, and a Canvas counts as paused while
 * none of its schedules runs and some were paused with it (see `framePause`).
 */

/** The longest pause with an end: a year (holidays, a house left empty). */
export const MAX_PAUSE_MS = 366 * 24 * 3600_000;

/** A valid end of a pause: a time ahead of now, at most a year away. */
export function parsePauseUntil(until: unknown, now = Date.now()): number {
  const t = typeof until === 'number' ? until : typeof until === 'string' && until.trim() ? Number(until) : NaN;
  if (!Number.isFinite(t) || t <= now || t > now + MAX_PAUSE_MS) throw new HttpError(400, 'pause_invalid');
  return Math.round(t);
}

/** The end of a pause as sent: none (null or left out, paused until resumed) or a valid time. */
export const parsePauseEnd = (until: unknown, now = Date.now()) => (until == null ? null : parsePauseUntil(until, now));

/**
 * Pauses the schedules of some Canvases (all of them without `frameIds`) until `until`, or with no
 * end. The running ones are paused. `withCanvas` (pausing the Canvas itself): those already paused
 * for a while join the Canvas pause too, so none of them resumes by itself before it ends (their
 * own end is kept when it comes later). Only those paused on their own with no end, kept aside
 * until resumed, are left alone.
 */
export function pausePlans(db: DB, until: number | null, { frameIds, withCanvas }: { frameIds?: number[]; withCanvas: boolean }, now = Date.now()) {
  const of = (cond: SQL | undefined) => (frameIds ? and(cond, inArray(schema.assignments.frameId, frameIds)) : cond);
  if (withCanvas) {
    const timed = db
      .select()
      .from(schema.assignments)
      .where(of(and(eq(schema.assignments.enabled, false), isNotNull(schema.assignments.pausedUntil), gt(schema.assignments.pausedUntil, now))))
      .all();
    for (const a of timed) {
      const end = until === null ? null : Math.max(until, a.pausedUntil!);
      db.update(schema.assignments).set({ pausedUntil: end, pausedWithCanvas: true }).where(eq(schema.assignments.id, a.id)).run();
    }
  }
  db.update(schema.assignments)
    .set({ enabled: false, pausedUntil: until, pausedWithCanvas: withCanvas })
    .where(of(eq(schema.assignments.enabled, true)))
    .run();
}

/**
 * Resumes one schedule. A change that fell due while paused counts again from now. One that
 * would change at the same minute as a running schedule of its Canvas stays paused: false.
 */
export function resumePlan(db: DB, a: Assignment, now = new Date()): boolean {
  const window = { activeFrom: a.activeFrom, activeTo: a.activeTo };
  const stale = a.nextChange !== null && a.nextChange <= now.getTime();
  const nextChange = stale ? (firstRun(a.schedule, now, window)?.getTime() ?? null) : a.nextChange;
  if (checkSchedule(db, a.frameId, { id: a.id, schedule: a.schedule, ...window, nextChange }, now).clash) return false;
  db.update(schema.assignments).set({ enabled: true, pausedUntil: null, pausedWithCanvas: false, nextChange }).where(eq(schema.assignments.id, a.id)).run();
  return true;
}

/**
 * Resumes some Canvases (all without `frameIds`) now: the schedules paused with them come back,
 * oldest first; those paused on their own stay as they are. Returns the schedules left paused
 * because they would clash.
 */
export function resumePlans(db: DB, frameIds?: number[], now = new Date()): Assignment[] {
  const withCanvas = and(eq(schema.assignments.enabled, false), eq(schema.assignments.pausedWithCanvas, true));
  const paused = db
    .select()
    .from(schema.assignments)
    .where(frameIds ? and(withCanvas, inArray(schema.assignments.frameId, frameIds)) : withCanvas)
    .orderBy(asc(schema.assignments.id))
    .all();
  return paused.filter((a) => !resumePlan(db, a, now));
}

/**
 * Schedules paused until a set time whose time has come: each resumes (oldest first). One that
 * would now clash with a schedule started meanwhile stays paused, on its own and with no end: it
 * waits to be resumed by hand. Returns the ids resumed and those left paused.
 */
export function resumeExpiredPlans(db: DB, now = new Date()): { resumed: number[]; kept: number[] } {
  const due = db
    .select()
    .from(schema.assignments)
    .where(and(eq(schema.assignments.enabled, false), isNotNull(schema.assignments.pausedUntil), lte(schema.assignments.pausedUntil, now.getTime())))
    .orderBy(asc(schema.assignments.id))
    .all();
  const resumed: number[] = [];
  const kept: number[] = [];
  for (const a of due) {
    if (resumePlan(db, a, now)) resumed.push(a.id);
    else {
      db.update(schema.assignments).set({ pausedUntil: null, pausedWithCanvas: false }).where(eq(schema.assignments.id, a.id)).run();
      kept.push(a.id);
    }
  }
  return { resumed, kept };
}

/**
 * Whether a Canvas is paused: none of its schedules runs and some were paused with it. Until the
 * first of those resumes by itself, or null when none has an end (paused until resumed).
 */
export function framePause(plans: Pick<Assignment, 'enabled' | 'pausedUntil' | 'pausedWithCanvas'>[], now = Date.now()) {
  const withCanvas = plans.filter((a) => !a.enabled && a.pausedWithCanvas);
  const paused = plans.length > 0 && !plans.some((a) => a.enabled) && withCanvas.length > 0;
  const ends = withCanvas.map((a) => a.pausedUntil).filter((t): t is number => t != null && t > now);
  return { paused, pausedUntil: paused && ends.length ? Math.min(...ends) : null };
}
