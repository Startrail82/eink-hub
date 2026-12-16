import { and, eq, isNotNull, lte } from 'drizzle-orm';
import { schema, type DB } from '../db/index.js';
import type { Frame } from '../db/schema.js';
import { HttpError } from './context.js';
import { getAssignments } from './display.js';
import { firstRun } from './schedule.js';

/**
 * Pausing a Canvas (#91): until `pausedUntil` its schedules make no automatic changes and
 * a frame that pulls is not woken for them. Photos sent by hand still show. The schedules
 * themselves are left as they are, so nothing has to be put back afterwards.
 */

/** The longest pause: a year (holidays, a house left empty). */
export const MAX_PAUSE_MS = 366 * 24 * 3600_000;

export const isPaused = (frame: Pick<Frame, 'pausedUntil'>, now = Date.now()) => frame.pausedUntil != null && frame.pausedUntil > now;

/** A valid end of a pause: a time ahead of now, at most a year away. */
export function parsePauseUntil(until: unknown, now = Date.now()): number {
  const t = typeof until === 'number' ? until : typeof until === 'string' && until.trim() ? Number(until) : NaN;
  if (!Number.isFinite(t) || t <= now || t > now + MAX_PAUSE_MS) throw new HttpError(400, 'pause_invalid');
  return Math.round(t);
}

export function pauseFrame(db: DB, frameId: number, until: number) {
  db.update(schema.frames).set({ pausedUntil: until }).where(eq(schema.frames.id, frameId)).run();
}

/**
 * Ends the pause of a Canvas. A change that fell due meanwhile is not made at once: like a
 * schedule that is resumed, it counts again from now.
 */
export function resumeFrame(db: DB, frameId: number, now = new Date()) {
  db.transaction((tx) => {
    tx.update(schema.frames).set({ pausedUntil: null }).where(eq(schema.frames.id, frameId)).run();
    for (const a of getAssignments(db, frameId)) {
      if (!a.enabled || a.nextChange == null || a.nextChange > now.getTime()) continue;
      const next = firstRun(a.schedule, now, a)?.getTime() ?? null;
      tx.update(schema.assignments).set({ nextChange: next }).where(eq(schema.assignments.id, a.id)).run();
    }
  });
}

/** Ends every pause whose time has come. Returns the ids of the Canvases resumed. */
export function resumeExpired(db: DB, now = new Date()): number[] {
  const ended = db
    .select({ id: schema.frames.id })
    .from(schema.frames)
    .where(and(isNotNull(schema.frames.pausedUntil), lte(schema.frames.pausedUntil, now.getTime())))
    .all()
    .map((f) => f.id);
  for (const id of ended) resumeFrame(db, id, now);
  return ended;
}

/** The frame as it is now: with its pause ended if its time has come. */
export function withPauseChecked(db: DB, frame: Frame, now = new Date()): Frame {
  if (frame.pausedUntil == null || frame.pausedUntil > now.getTime()) return frame;
  resumeFrame(db, frame.id, now);
  return { ...frame, pausedUntil: null };
}
