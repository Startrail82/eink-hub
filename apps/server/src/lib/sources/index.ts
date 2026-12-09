import type { DB } from '../../db/index.js';
import type { Collection, CollectionType } from '../../db/schema.js';
import type { Lang } from '../../i18n.js';
import { aiSource } from '../ai/source.js';
import { apodSource } from '../apod/source.js';
import { commonsSource } from '../commons/source.js';
import type { Ctx } from '../context.js';
import { immichSource } from './immich.js';
import { uploadsSource } from './uploads.js';
import { weatherSource } from '../weather/source.js';

/**
 * What a source does when it fills a collection by itself: an automatic collection of one of its
 * `types`, with the settings of that source. The collection is tied to its source by its type only.
 */
export interface FillCapability {
  /** The collection types this source owns (see `collectionTypes` below). */
  types: readonly CollectionType[];
  /**
   * Whether its pictures are made on demand for the Canvas's own shape (AI, weather) instead of
   * taken from existing photos. Such a collection shows its newest picture not yet shown, and
   * its pictures are not matched to the Canvas's orientation. It also gets "Generate now".
   */
  generated?: boolean;
  /**
   * Only its newest picture is worth showing (a forecast is stale once a newer one exists): a
   * Canvas shows that one even when it has shown it already, never an older one.
   */
  latestOnly?: boolean;
  /**
   * Its pictures arrive one at a time and the newest is the one to see (the picture of the day): a
   * Canvas shows the newest picture it has not shown yet, and the schedule's order does not apply.
   * Always so for a `generated` source.
   */
  showsNewest?: boolean;
  /** `refresh` takes long: Sync answers at once and the work goes on in the background. */
  background?: boolean;
  /** Reject a collection's settings that could never work; throw an HttpError with the reason. */
  checkConfig?(config: Record<string, unknown>, lang: Lang): void;
  /**
   * Fill the collection now: on creation, on "Sync" and "Generate now". Never throws: a failure is
   * stored on the collection (`syncError`) and recorded for the service log.
   */
  refresh(ctx: Ctx, c: Collection): Promise<void>;
  /** Whether the collection is stale and should be refreshed right before a Canvas picks from it. */
  isDue?(c: Collection, now: Date): boolean;
  /** Whether a refresh of this collection is running (shown as "generating" in the UI). */
  isBusy?(collectionId: number): boolean;
  /**
   * Called every minute by the scheduler, in a job of its own so a slow source never holds up
   * another: make what is needed ahead of the Canvases that will show it.
   */
  pregenerate?(ctx: Ctx, now?: number): Promise<void>;
  /** Drop what the source keeps outside the collection when the collection is deleted. */
  forget?(db: DB, collectionId: number): void;
}

/** One picture a source offers, as the web app lists it. */
export interface BrowseItem {
  /** The source's own id for the picture (an Immich asset id, an image id of the Uploads source). */
  id: string;
  name?: string;
  takenAt?: string | number;
  favorite?: boolean;
  orientation?: 'landscape' | 'portrait' | 'square' | null;
  /** Where its thumbnail is (a path on this hub). */
  thumb: string;
}

/**
 * What a source does when you look through it and pick single pictures: list what it has, and bring
 * the chosen pictures into the hub as pictures of its own, which a hand-picked collection can hold.
 */
export interface BrowseCapability {
  /**
   * One page of pictures. `query` is what the request asked for: `page` (from 1) and whatever else
   * the source understands (Immich: `albumId`, `personIds`, `favorites`, `q`, `all`). `nextPage` is
   * null on the last page.
   */
  items(ctx: Ctx, query: Record<string, string>): Promise<{ items: BrowseItem[]; nextPage: number | null }>;
  /** Bring the chosen pictures (by the ids `items` gave) into the hub; returns their image ids, in order. */
  import(ctx: Ctx, ids: string[]): Promise<number[]>;
}

/**
 * A source: a place pictures come from (Uploads, Immich, AI pictures, the pictures of the day of NASA and Wikimedia Commons). What it can do is a set of
 * optional capabilities, so a new source is one object that implements them plus one entry in
 * `sources` below. See docs-site/development/sources.md.
 *
 * - `fill`: fills automatic collections of its own types by itself (Immich, AI, weather).
 * - `browse`: lets you look through it and pick single pictures for a hand-picked collection
 *   (Uploads, Immich). The hub serves it at `GET /api/sources/:id/items` and `POST /api/sources/:id/import`.
 *
 * A source does at least one of them. `manual` is not a source's type: it is the collection type
 * of a hand-picked collection, which holds single pictures from any source that can browse.
 */
export interface Source {
  /** Stable name, used for the scheduler job and in logs. */
  id: string;
  fill?: FillCapability;
  browse?: BrowseCapability;
  /** Whether the source is ready to use (set up, reachable settings present). Defaults to always. */
  configured?(db: DB): boolean;
}

/** Every source the hub knows. Built on use, so the sources can import what they need. */
export const sources = (): Source[] => [uploadsSource, immichSource, aiSource, apodSource, commonsSource, weatherSource];

/** The collection types a source fills; none when it only browses. */
export const typesOf = (s: Source): readonly CollectionType[] => s.fill?.types ?? [];

/** The source behind an automatic collection type; none for a hand-picked one (`manual`). */
export const sourceOf = (type: CollectionType): Source | undefined => sources().find((s) => typesOf(s).includes(type));

/** How the source behind an automatic collection type fills it. */
export const fillOf = (type: CollectionType): FillCapability | undefined => sourceOf(type)?.fill;

/** Whether a Canvas shows the newest picture of such a collection, whatever its schedule's order. */
export const showsNewest = (type: CollectionType): boolean => {
  const f = fillOf(type);
  return !!(f?.generated || f?.showsNewest);
};

/** Every valid collection type: `manual` (hand-picked) and whatever the sources fill. */
export const collectionTypes = (): CollectionType[] => ['manual', ...sources().flatMap(typesOf)];
export const isCollectionType = (type: unknown): type is CollectionType => typeof type === 'string' && collectionTypes().includes(type);
