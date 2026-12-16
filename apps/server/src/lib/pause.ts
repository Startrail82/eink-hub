import { and, asc, eq, inArray, isNotNull, lte } from 'drizzle-orm';
import { schema, type DB } from '../db/index.js';
import type { Assignment } from '../db/schema.js';
import { HttpError } from './context.js';
import { checkSchedule } from './plan.js';
import { firstRun } from './schedule.js';

/**
 * Pausing (#91) lives on the schedules: a paused schedule (`enabled` false) makes no changes
 * and a frame that pulls is not woken for it; photos sent by hand still show.
 *
 * - Paused until a set time (`pausedUntil`): a pause for a while. It ends by itself.
 * - Paused with no end: kept aside by hand (an alternative for another season, say) until resumed.
 *
 * Pausing a Canvas pauses its running schedules until a set time, so each schedule shows the
 * same "Paused until …" however it was paused. A Canvas counts as paused while none of its
 * schedules runs and some of them wait for a set time (see `framePausedUntil`).
 */

/** The longest pause: a year (holidays, a house left empty). */
export const MAX_PAUSE_MS = 366 * 24 * 3600_000;

/** A valid end of a pause: a time ahead of now, at most a year away. */
export function parsePauseUntil(until: unknown, now = Date.now()): number {
  const t = typeof until === 'number' ? until : typeof until === 'string' && until.trim() ? Number(until) : NaN;
  if (!Number.isFinite(t) || t <= now || t > now + MAX_PAUSE_MS) throw new HttpError(400, 'pause_invalid');
  return Math.round(t);
}

/** Pauses the running schedules of some Canvases (all of them without `frameIds`) until `until`. */
export function pausePlans(db: DB, until: number | null, frameIds?: number[]) {
  const running = eq(schema.assignments.enabled, true);
  db.update(schema.assignments)
    .set({ enabled: false, pausedUntil: until })
    .where(frameIds ? and(running, inArray(schema.assignments.frameId, frameIds)) : running)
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
  db.update(schema.assignments).set({ enabled: true, pausedUntil: null, nextChange }).where(eq(schema.assignments.id, a.id)).run();
  return true;
}

/**
 * Ends the pause of some Canvases (all without `frameIds`) now: their schedules paused until a
 * set time resume, oldest first. Those kept aside with no end stay as they are. Returns the
 * schedules left paused because they would clash.
 */
export function resumePlans(db: DB, frameIds?: number[], now = new Date()): Assignment[] {
  const timed = and(eq(schema.assignments.enabled, false), isNotNull(schema.assignments.pausedUntil));
  const paused = db
    .select()
    .from(schema.assignments)
    .where(frameIds ? and(timed, inArray(schema.assignments.frameId, frameIds)) : timed)
    .orderBy(asc(schema.assignments.id))
    .all();
  return paused.filter((a) => !resumePlan(db, a, now));
}

/**
 * Schedules paused until a set time whose time has come: each resumes (oldest first). One that
 * would now clash with a schedule started meanwhile stays paused, with no end: it waits to be
 * resumed by hand. Returns the ids resumed and those left paused.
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
      db.update(schema.assignments).set({ pausedUntil: null }).where(eq(schema.assignments.id, a.id)).run();
      kept.push(a.id);
    }
  }
  return { resumed, kept };
}

/**
 * Until when a Canvas is paused: while none of its schedules runs, the first time one of them
 * resumes by itself. Null when one runs, or none is waiting for a set time.
 */
export function framePausedUntil(plans: Pick<Assignment, 'enabled' | 'pausedUntil'>[], now = Date.now()): number | null {
  if (!plans.length || plans.some((a) => a.enabled)) return null;
  const ends = plans.map((a) => a.pausedUntil).filter((t): t is number => t != null && t > now);
  return ends.length ? Math.min(...ends) : null;
}

