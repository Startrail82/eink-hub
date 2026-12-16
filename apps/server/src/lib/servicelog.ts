import { and, desc, eq, gt, inArray, lt, notInArray } from 'drizzle-orm';
import { schema, type DB } from '../db/index.js';
import type { Lang } from '../i18n.js';
import { readStoredError, ServiceError, storeError, type Service } from './errors.js';
import { DeviceError } from '../device/client.js';

/** What the Hub was doing when the service failed; the Logs page has a label for each. */
export type ServiceAction =
  | 'collection_sync'
  | 'ai_generation'
  | 'ai_test'
  | 'weather_test'
  | 'weather_check'
  | 'weather_preview'
  | 'photo_label'
  | 'schedule'
  | 'pull'
  | 'status'
  | 'immich_test'
  | 'unsplash_test'
  | 'battery_alert'
  | 'alert_test'
  | 'request';

export interface ServiceErrorWhere {
  action: ServiceAction;
  /** Used when the error itself names no service (a plain Error during an AI generation, say). */
  service?: Service;
  context?: string;
  frameId?: number;
  collectionId?: number;
}

/** Repeats of one failure within this long share a row. */
const GROUP_MS = 24 * 3600_000;
const KEEP_MS = 30 * 24 * 3600_000;
const MAX_ROWS = 500;

/**
 * Keep a failure of an outside service for the Logs page. The same failure again (same service,
 * action, Canvas, collection and message) within a day only bumps the count and the time. A Canvas
 * that is asleep is not a failure, and an error with no service is a bug for the Hub's own log.
 */
export function recordServiceError(db: DB, err: unknown, where: ServiceErrorWhere, now = Date.now()) {
  const service = err instanceof ServiceError ? err.service : where.service;
  if (!service) return;
  // Asleep or offline is normal for a frame (a SwitchBot one says so through its cloud); an unreachable cloud is not.
  if (err instanceof DeviceError && err.offline && (err.service === 'canvas' || err.key === 'canvas_offline')) return;
  const error = storeError(err);
  const what = err instanceof ServiceError && err.key ? `${err.key}:${JSON.stringify(err.vars ?? {})}` : error;
  const fingerprint = [service, where.action, where.context ?? '', where.frameId ?? '', where.collectionId ?? '', what].join('|');
  try {
    const same = db
      .select({ id: schema.serviceErrors.id, count: schema.serviceErrors.count })
      .from(schema.serviceErrors)
      .where(and(eq(schema.serviceErrors.fingerprint, fingerprint), gt(schema.serviceErrors.lastAt, now - GROUP_MS)))
      .orderBy(desc(schema.serviceErrors.lastAt))
      .get();
    if (same) {
      // The newest technical detail wins: it is the one worth reading.
      db.update(schema.serviceErrors).set({ count: same.count + 1, lastAt: now, error }).where(eq(schema.serviceErrors.id, same.id)).run();
      return;
    }
    db.insert(schema.serviceErrors)
      .values({ service, action: where.action, context: where.context ?? null, frameId: where.frameId ?? null, collectionId: where.collectionId ?? null, error, fingerprint, firstAt: now, lastAt: now })
      .run();
    pruneServiceErrors(db, now);
  } catch {
    /* the log must never break what failed in the first place */
  }
}

export function pruneServiceErrors(db: DB, now = Date.now()) {
  db.delete(schema.serviceErrors).where(lt(schema.serviceErrors.lastAt, now - KEEP_MS)).run();
  const keep = db.select({ id: schema.serviceErrors.id }).from(schema.serviceErrors).orderBy(desc(schema.serviceErrors.lastAt)).limit(MAX_ROWS).all();
  if (keep.length === MAX_ROWS) db.delete(schema.serviceErrors).where(notInArray(schema.serviceErrors.id, keep.map((k) => k.id))).run();
}

export interface ServiceErrorEntry {
  id: number;
  service: Service;
  action: ServiceAction;
  context: string | null;
  frameId: number | null;
  frameName: string | null;
  collectionId: number | null;
  collectionName: string | null;
  /** In the language asked for. */
  message: string;
  /** The service's technical text (status, body), when there is more than the message. */
  detail: string | null;
  count: number;
  firstAt: number;
  lastAt: number;
}

/** The kept failures, newest first, with the message in `lang` and the names of their Canvas and collection. */
export function listServiceErrors(db: DB, lang: Lang, opts: { service?: string; limit?: number } = {}): ServiceErrorEntry[] {
  const rows = db
    .select()
    .from(schema.serviceErrors)
    .where(opts.service ? eq(schema.serviceErrors.service, opts.service) : undefined)
    .orderBy(desc(schema.serviceErrors.lastAt))
    .limit(opts.limit ?? 200)
    .all();
  const frameIds = [...new Set(rows.map((r) => r.frameId).filter((id): id is number => id !== null))];
  const collectionIds = [...new Set(rows.map((r) => r.collectionId).filter((id): id is number => id !== null))];
  const frames = new Map(
    frameIds.length ? db.select({ id: schema.frames.id, name: schema.frames.name }).from(schema.frames).where(inArray(schema.frames.id, frameIds)).all().map((f) => [f.id, f.name]) : [],
  );
  const collections = new Map(
    collectionIds.length
      ? db.select({ id: schema.collections.id, name: schema.collections.name }).from(schema.collections).where(inArray(schema.collections.id, collectionIds)).all().map((c) => [c.id, c.name])
      : [],
  );
  return rows.map((r) => {
    const e = readStoredError(lang, r.error)!;
    return {
      id: r.id,
      service: r.service as Service,
      action: r.action as ServiceAction,
      context: r.context,
      frameId: r.frameId,
      frameName: r.frameId === null ? null : (frames.get(r.frameId) ?? null),
      collectionId: r.collectionId,
      collectionName: r.collectionId === null ? null : (collections.get(r.collectionId) ?? null),
      message: e.error,
      detail: e.detail ?? null,
      count: r.count,
      firstAt: r.firstAt,
      lastAt: r.lastAt,
    };
  });
}

export function clearServiceErrors(db: DB) {
  db.delete(schema.serviceErrors).run();
}

/**
 * One failure as a line of text, in English, for a file to attach to a bug report:
 * last time, service, action, where, repeats, message and the service's technical text.
 */
export function formatServiceError(e: ServiceErrorEntry): string {
  const where = [e.frameName && `Canvas "${e.frameName}"`, e.collectionName && `collection "${e.collectionName}"`, e.context].filter(Boolean).join(', ');
  const times = e.count > 1 ? ` (x${e.count} since ${new Date(e.firstAt).toISOString()})` : '';
  return `${new Date(e.lastAt).toISOString()} ${e.service} ${e.action}${where ? ` [${where}]` : ''}${times}: ${e.message}${e.detail ? `\n    ${e.detail}` : ''}`;
}
