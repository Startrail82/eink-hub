import { eq } from 'drizzle-orm';
import { getSetting, schema, type DB } from '../db/index.js';
import { notifyBatteryLow } from './notify.js';

/** Percentage points above the threshold the battery must climb before the next alert can fire. */
export const REARM_MARGIN = 5;

/** Alert settings, with defaults: on, 20 %, no webhook. The threshold is kept within 5-50. */
export function alertSettings(db: DB): { enabled: boolean; threshold: number; webhook: string } {
  const raw = getSetting(db, 'batteryAlertThreshold');
  const n = Number(raw);
  const threshold = raw && Number.isFinite(n) ? Math.min(50, Math.max(5, Math.round(n))) : 20;
  return { enabled: getSetting(db, 'batteryAlerts') !== '0', threshold, webhook: getSetting(db, 'batteryAlertWebhook') ?? '' };
}

/**
 * What a reading means for a frame: 'alert' when it falls to the threshold (once), 'rearm' once it
 * has recovered REARM_MARGIN above it. The gap keeps a level hovering around the threshold from
 * alerting over and over.
 */
export function batteryTransition(lowSince: number | null, level: number, threshold: number): 'alert' | 'rearm' | null {
  if (lowSince === null) return level <= threshold ? 'alert' : null;
  return level >= threshold + REARM_MARGIN ? 'rearm' : null;
}

/**
 * Called on every battery reading, whether or not statistics are on. Never throws: alerting must
 * not be able to fail a frame's request, so a bug in it is only logged.
 */
export function checkBattery(db: DB, frameId: number, level: number, now = Date.now()): void {
  try {
    if (!Number.isFinite(level)) return;
    const { enabled, threshold } = alertSettings(db);
    if (!enabled) return;
    const frame = db.select({ lowSince: schema.frames.batteryLowSince }).from(schema.frames).where(eq(schema.frames.id, frameId)).get();
    if (!frame) return;
    const t = batteryTransition(frame.lowSince, level, threshold);
    if (!t) return;
    db.update(schema.frames).set({ batteryLowSince: t === 'alert' ? now : null }).where(eq(schema.frames.id, frameId)).run();
    if (t === 'alert') notifyBatteryLow(db, frameId, level).catch(() => {});
  } catch (err) {
    console.error('Battery alert check failed:', err);
  }
}
