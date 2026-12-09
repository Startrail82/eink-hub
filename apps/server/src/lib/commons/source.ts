import { and, eq, like } from 'drizzle-orm';
import { schema, type DB } from '../../db/index.js';
import type { Collection } from '../../db/schema.js';
import { hubLang } from '../../i18n.js';
import { addItems, prune, refreshCount } from '../collections.js';
import { HttpError, type Ctx } from '../context.js';
import { storeError } from '../errors.js';
import { saveLocalUpload } from '../images.js';
import { recordServiceError } from '../servicelog.js';
import { memoriesDay } from '../sources/immich.js';
import type { Source } from '../sources/index.js';
import { downloadPicture, fetchFeatured, FIRST_DAY, isPicture, plateText, type CommonsDay } from './client.js';

export const commonsModes = ['today', 'random'] as const;
export type CommonsMode = (typeof commonsModes)[number];

/** A Commons picture-of-the-day collection's settings, kept in its config. */
export interface CommonsCollectionConfig {
  /** `today`: the newest picture each day. `random`: the picture of a random day since 2016 each day. */
  mode: CommonsMode;
  /** How many pictures to keep, newest first. */
  keep: number;
  /** `today` only: on a day that is not a picture (a video), add a random day of the archive instead of keeping the last picture. */
  randomOnVideo: boolean;
}

export const COMMONS_KEEP_DEFAULT = 7;
export const COMMONS_KEEP_MAX = 60;
/** How many days back to look for the newest picture: today's may be a video, or not out yet. */
const LOOKBACK_DAYS = 3;
/** How many random days to try, to find one that is a picture and not in the collection yet. */
const RANDOM_TRIES = 5;

export function commonsConfig(c: Pick<Collection, 'config'>): CommonsCollectionConfig {
  const cfg = (c.config ?? {}) as Partial<CommonsCollectionConfig>;
  return {
    mode: commonsModes.includes(cfg.mode as CommonsMode) ? (cfg.mode as CommonsMode) : 'today',
    keep: Number.isInteger(cfg.keep) ? Math.min(COMMONS_KEEP_MAX, Math.max(1, cfg.keep as number)) : COMMONS_KEEP_DEFAULT,
    randomOnVideo: cfg.randomOnVideo === true,
  };
}

/** Settings that could never work: an unknown mode, or a number of pictures out of range. */
export function checkCommonsConfig(config: Record<string, unknown>) {
  const { mode, keep, randomOnVideo } = config;
  const bad =
    (mode !== undefined && !commonsModes.includes(mode as CommonsMode)) ||
    (randomOnVideo !== undefined && typeof randomOnVideo !== 'boolean') ||
    (keep !== undefined && (!Number.isInteger(keep) || (keep as number) < 1 || (keep as number) > COMMONS_KEEP_MAX));
  if (bad) throw new HttpError(400, 'commons_config_invalid');
}

/**
 * The file name a day's picture is stored under; it also tells which days a collection already has.
 * A random day added in place of a video day also names that day (`commons-2019-03-02-for-2026-12-09.jpg`),
 * so it is added once for it.
 */
const fileName = (d: CommonsDay, ext: string, forDay?: string) => `commons-${d.date}${forDay ? `-for-${forDay}` : ''}${ext}`;

/** The days (YYYY-MM-DD) whose pictures the collection holds. */
export function daysIn(db: DB, collectionId: number): Set<string> {
  const rows = db
    .select({ name: schema.images.originalName })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(and(eq(schema.collectionItems.collectionId, collectionId), like(schema.images.originalName, 'commons-%')))
    .all();
  // Both the day of the picture and the video day it stands in for.
  return new Set(rows.flatMap((r) => [...(r.name ?? '').matchAll(/\d{4}-\d{2}-\d{2}/g)].map((m) => m[0])));
}

/** YYYY-MM-DD in UTC, `days` days before `now`. */
const utcDay = (now: Date | number, days = 0) => new Date(new Date(now).getTime() - days * 86400_000).toISOString().slice(0, 10);

/** A random day from FIRST_DAY to yesterday. */
function randomDay(now: Date, random = Math.random): string {
  const first = Date.parse(`${FIRST_DAY}T12:00:00Z`);
  const last = Date.parse(`${utcDay(now, 1)}T12:00:00Z`);
  return utcDay(first + Math.floor(random() * ((last - first) / 86400_000 + 1)) * 86400_000);
}

/**
 * The day to add: the newest picture, or a random one, that the collection does not hold yet; with
 * `forDay`, the video day it stands in for.
 */
async function nextDay(db: DB, c: Collection, cfg: CommonsCollectionConfig, now: Date): Promise<{ day: CommonsDay; forDay?: string } | undefined> {
  const have = daysIn(db, c.id);
  const lang = hubLang(db);
  const randomPicture = async () => {
    for (let i = 0; i < RANDOM_TRIES; i++) {
      const day = randomDay(now);
      if (have.has(day)) continue;
      const d = await fetchFeatured(lang, day);
      if (d && isPicture(d)) return d;
    }
    return undefined;
  };
  if (cfg.mode === 'random') {
    const day = await randomPicture();
    return day && { day };
  }
  // The newest day that is a picture; a day that is a video keeps the last picture, or gets a random
  // day of the archive in its place when asked to. A day that fails is passed over too; when no day
  // answers, the first failure is the one kept.
  let failure: unknown;
  let newest = true;
  for (let back = 0; back <= LOOKBACK_DAYS; back++) {
    const date = utcDay(now, back);
    if (have.has(date)) return undefined;
    try {
      const d = await fetchFeatured(lang, date);
      if (d && isPicture(d)) return { day: d };
      if (d && newest && cfg.randomOnVideo) {
        const day = await randomPicture();
        return day && { day, forDay: date };
      }
      if (d) newest = false;
    } catch (err) {
      failure ??= err;
    }
  }
  if (failure) throw failure;
  return undefined;
}

/** Fill a Commons picture-of-the-day collection: add the day's picture, with its description, author and licence, and drop the oldest. */
export async function refreshCommons(ctx: Ctx, c: Collection, now = new Date()) {
  try {
    const cfg = commonsConfig(c);
    const next = await nextDay(ctx.db, c, cfg, now);
    if (next) {
      const { day } = next;
      const { buf, ext } = await downloadPicture(day);
      const plate = plateText(day, hubLang(ctx.db));
      const img = await saveLocalUpload(ctx.db, buf, fileName(day, ext, next.forDay), {
        ...plate,
        // Midday, so the date reads the same in every time zone.
        takenAt: Date.parse(`${day.date}T12:00:00Z`),
      });
      addItems(ctx.db, c.id, [img.id]);
      ctx.log.info({ collection: c.id, image: img.id, day: day.date }, 'Commons picture added');
      await prune(ctx.db, c.id, cfg.keep);
    }
    ctx.db.update(schema.collections).set({ lastSync: now.getTime(), syncError: null }).where(eq(schema.collections.id, c.id)).run();
  } catch (err) {
    ctx.log.warn({ err, collection: c.id }, 'Commons sync failed');
    ctx.db.update(schema.collections).set({ syncError: storeError(err) }).where(eq(schema.collections.id, c.id)).run();
    recordServiceError(ctx.db, err, { action: 'collection_sync', collectionId: c.id, service: 'commons' });
  }
  refreshCount(ctx.db, c.id);
}

/**
 * Whether to ask Commons again: never asked, or a new day here. For today's picture also a new day in
 * UTC, when Commons changes its picture (which may come hours after the hub's midnight, or before it).
 */
export function commonsIsDue(c: Collection, now: Date): boolean {
  if (!c.lastSync) return true;
  const last = new Date(c.lastSync);
  if (memoriesDay(last) !== memoriesDay(now)) return true;
  return commonsConfig(c).mode === 'today' && utcDay(last) !== utcDay(now);
}

/** The Wikimedia Commons picture of the day: one picture a day, with its description, author and licence for the plate. */
export const commonsSource: Source = {
  id: 'commons',
  // Always ready: the feed needs no key.
  fill: {
    types: ['commons'],
    // A Canvas shows the newest day, not one of the kept ones in the schedule's order.
    showsNewest: true,
    checkConfig: (config) => checkCommonsConfig(config),
    refresh: (ctx, c) => refreshCommons(ctx, c),
    isDue: commonsIsDue,
  },
};
