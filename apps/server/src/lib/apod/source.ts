import { and, eq, like } from 'drizzle-orm';
import { schema, type DB } from '../../db/index.js';
import type { Collection } from '../../db/schema.js';
import { addItems, prune, refreshCount } from '../collections.js';
import { HttpError, type Ctx } from '../context.js';
import { storeError } from '../errors.js';
import { saveLocalUpload } from '../images.js';
import { recordServiceError } from '../servicelog.js';
import { memoriesDay } from '../sources/immich.js';
import type { Source } from '../sources/index.js';
import { downloadPicture, fetchApod, fetchApodFeed, isPicture, pictureExt, tidy, type ApodEntry } from './client.js';
import { apodApiKey } from './settings.js';

export const apodModes = ['today', 'random'] as const;
export type ApodMode = (typeof apodModes)[number];

/** A picture-of-the-day collection's settings, kept in its config. */
export interface ApodCollectionConfig {
  /** `today`: the newest picture each day. `random`: one day at random from the archive each day. */
  mode: ApodMode;
  /** How many pictures to keep, newest first. */
  keep: number;
  /** `today` only: on a video day, add a random day of the archive instead of keeping the last picture. */
  randomOnVideo: boolean;
}

export const APOD_KEEP_DEFAULT = 7;
export const APOD_KEEP_MAX = 60;
/** How many days back to look for the newest picture: today may be a video, and the hub's day may start before NASA's. */
const LOOKBACK_DAYS = 7;
/** How many random days to ask for at once, to find one that is a picture and not in the collection yet. */
const RANDOM_COUNT = 5;
/** Check again after this long: APOD's day is in US Eastern time, so today's picture comes out during the hub's day. */
const CHECK_EVERY_MS = 3 * 3600_000;

export function apodConfig(c: Pick<Collection, 'config'>): ApodCollectionConfig {
  const cfg = (c.config ?? {}) as Partial<ApodCollectionConfig>;
  return {
    mode: apodModes.includes(cfg.mode as ApodMode) ? (cfg.mode as ApodMode) : 'today',
    keep: Number.isInteger(cfg.keep) ? Math.min(APOD_KEEP_MAX, Math.max(1, cfg.keep as number)) : APOD_KEEP_DEFAULT,
    randomOnVideo: cfg.randomOnVideo === true,
  };
}

/** Settings that could never work: an unknown mode, or a number of pictures out of range. */
export function checkApodConfig(config: Record<string, unknown>) {
  const { mode, keep, randomOnVideo } = config;
  const bad =
    (mode !== undefined && !apodModes.includes(mode as ApodMode)) ||
    (randomOnVideo !== undefined && typeof randomOnVideo !== 'boolean') ||
    (keep !== undefined && (!Number.isInteger(keep) || (keep as number) < 1 || (keep as number) > APOD_KEEP_MAX));
  if (bad) throw new HttpError(400, 'apod_config_invalid');
}

/**
 * The file name a day's picture is stored under; it also tells which days a collection already has.
 * A random day added in place of a video day also names that day (`apod-1998-03-02-for-2026-12-09.jpg`),
 * so it is added once for it.
 */
const fileName = (e: ApodEntry, forDay?: string) => `apod-${e.date}${forDay ? `-for-${forDay}` : ''}${pictureExt(e)}`;

/** The days (YYYY-MM-DD) whose pictures the collection holds. */
export function daysIn(db: DB, collectionId: number): Set<string> {
  const rows = db
    .select({ name: schema.images.originalName })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(and(eq(schema.collectionItems.collectionId, collectionId), like(schema.images.originalName, 'apod-%')))
    .all();
  const days = new Set<string>();
  for (const r of rows) {
    // Both the day of the picture and the video day it stands in for.
    for (const m of (r.name ?? '').matchAll(/\d{4}-\d{2}-\d{2}/g)) days.add(m[0]);
  }
  return days;
}

/** YYYY-MM-DD of `days` days before `now`, in UTC (NASA's day is a few hours behind it). */
function daysBefore(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86400_000).toISOString().slice(0, 10);
}

/** The first answer of `tries` that works; when none does, the first one's failure. */
async function firstOf<T>(...tries: (() => Promise<T>)[]): Promise<T> {
  let first: unknown;
  for (const t of tries) {
    try {
      return await t();
    } catch (err) {
      first ??= err;
    }
  }
  throw first;
}

/** A random order of `list` (Fisher–Yates). */
function shuffled<T>(list: T[], random = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * The day to add: the newest picture, or a random one, that the collection does not hold yet.
 * Today's picture comes from the APOD site's feed (no key, no limit), else from the API. Random days
 * come from the API, which has the whole archive, else from the feed's last 30 days.
 */
async function nextDay(db: DB, c: Collection, cfg: ApodCollectionConfig, now: Date): Promise<{ day: ApodEntry; forDay?: string } | undefined> {
  const have = daysIn(db, c.id);
  const key = apodApiKey(db);
  const fresh = (e: ApodEntry) => isPicture(e) && !have.has(e.date);
  const randomDay = async () =>
    (
      await firstOf(
        () => fetchApod(key, { count: RANDOM_COUNT }),
        async () => shuffled(await fetchApodFeed()),
      )
    ).find(fresh);
  if (cfg.mode === 'random') {
    const day = await randomDay();
    return day && { day };
  }
  const days = await firstOf(
    () => fetchApodFeed(),
    () => fetchApod(key, { startDate: daysBefore(now, LOOKBACK_DAYS) }),
  );
  const today = days.at(-1);
  // A video day: a random day of the archive in its place, once, when asked to.
  if (today && !isPicture(today) && cfg.randomOnVideo) {
    if (have.has(today.date)) return undefined;
    const day = await randomDay();
    return day && { day, forDay: today.date };
  }
  // The newest day that is a picture; a video day keeps the last picture.
  const newest = days.filter(isPicture).at(-1);
  return newest && fresh(newest) ? { day: newest } : undefined;
}

/** Fill a picture-of-the-day collection: add the day's picture, with its title, explanation and credit, and drop the oldest. */
export async function refreshApod(ctx: Ctx, c: Collection, now = new Date()) {
  try {
    const cfg = apodConfig(c);
    const next = await nextDay(ctx.db, c, cfg, now);
    if (next) {
      const { day } = next;
      const img = await saveLocalUpload(ctx.db, await downloadPicture(day), fileName(day, next.forDay), {
        title: tidy(day.title),
        description: tidy(day.explanation),
        credit: tidy(day.copyright) ? `© ${tidy(day.copyright)}` : null,
        // Midday, so the date reads the same in every time zone.
        takenAt: Date.parse(`${day.date}T12:00:00Z`),
      });
      addItems(ctx.db, c.id, [img.id]);
      ctx.log.info({ collection: c.id, image: img.id, day: day.date }, 'APOD picture added');
      await prune(ctx.db, c.id, cfg.keep);
    }
    ctx.db.update(schema.collections).set({ lastSync: now.getTime(), syncError: null }).where(eq(schema.collections.id, c.id)).run();
  } catch (err) {
    ctx.log.warn({ err, collection: c.id }, 'APOD sync failed');
    ctx.db.update(schema.collections).set({ syncError: storeError(err) }).where(eq(schema.collections.id, c.id)).run();
    recordServiceError(ctx.db, err, { action: 'collection_sync', collectionId: c.id, service: 'apod' });
  }
  refreshCount(ctx.db, c.id);
}

/** Whether to ask NASA again: never asked, a new day here, or (for today's picture) a few hours later. */
export function apodIsDue(c: Collection, now: Date): boolean {
  if (!c.lastSync) return true;
  if (memoriesDay(new Date(c.lastSync)) !== memoriesDay(now)) return true;
  return apodConfig(c).mode === 'today' && now.getTime() - c.lastSync > CHECK_EVERY_MS;
}

/** NASA's Astronomy Picture of the Day: one picture a day, with its title and explanation for the plate. */
export const apodSource: Source = {
  id: 'apod',
  // Always ready: without a key of its own it uses NASA's DEMO_KEY.
  fill: {
    types: ['apod'],
    // A Canvas shows the newest day, not one of the kept ones in the schedule's order.
    showsNewest: true,
    checkConfig: (config) => checkApodConfig(config),
    refresh: (ctx, c) => refreshApod(ctx, c),
    isDue: apodIsDue,
  },
};
