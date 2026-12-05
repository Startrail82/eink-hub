import type { DB } from '../../db/index.js';
import type { Collection, CollectionType } from '../../db/schema.js';
import type { Lang } from '../../i18n.js';
import { aiSource } from '../ai/source.js';
import type { Ctx } from '../context.js';
import { weatherSource } from '../weather/source.js';
import { immichSource } from './immich.js';
import { uploadsSource } from './uploads.js';

/**
 * A source: a place pictures come from (Uploads, Immich, AI pictures, a weather report). A source can do two things,
 * both optional:
 *
 * - let you pick single pictures for a hand-picked collection (`pick`), and
 * - fill an automatic collection by itself (`types` is not empty: each type is one kind of
 *   automatic collection, with the settings of that source).
 *
 * Uploads only picks, AI only fills, Immich does both. The rest of the hub only knows this
 * interface, so a new source is one object that implements it plus one entry in `dynamicSources`
 * below. See docs-site/development/sources.md.
 *
 * An automatic collection has exactly one source for now. Nothing here assumes that for good:
 * a collection is tied to a source by its type only, so a collection that mixes several
 * sources could later be added next to it (a `collection_sources` table) without changing this interface.
 */
export interface DynamicSource {
  /** Stable name, used for the scheduler job and in logs. */
  id: string;
  /** The automatic collection types this source owns (see `collectionTypes` below); none for a source that only picks. */
  types: readonly CollectionType[];
  /**
   * Whether you can browse this source and pick single pictures from it for a hand-picked
   * collection. The web app shows such a source under Sources with an "add to a collection" action.
   */
  pick?: boolean;
  /**
   * Whether its pictures are made on demand for the Canvas's own shape (AI, weather) instead of
   * taken from existing photos. Such a collection shows its newest picture not yet shown, and
   * its pictures are not matched to the Canvas's orientation. It also gets "Generate now".
   */
  generated?: boolean;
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

/** Every dynamic source the hub knows. Built on use, so the sources can import what they need. */
export const dynamicSources = (): DynamicSource[] => [uploadsSource, immichSource, aiSource, weatherSource];

/** Whether a source fills automatic collections (as opposed to one that only picks single pictures). */
export const fillsCollections = (s: DynamicSource): boolean => s.types.length > 0;

/** The source behind an automatic collection type; none for a hand-picked collection (`manual`). */
export const sourceOf = (type: CollectionType): DynamicSource | undefined => dynamicSources().find((s) => s.types.includes(type));

/** Every valid collection type: `manual` (hand-picked, pictures from any source) and whatever the sources own. */
export const collectionTypes = (): CollectionType[] => ['manual', ...dynamicSources().flatMap((s) => s.types)];
export const isCollectionType = (type: unknown): type is CollectionType => typeof type === 'string' && collectionTypes().includes(type);
