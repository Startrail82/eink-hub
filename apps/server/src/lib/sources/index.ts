import type { DB } from '../../db/index.js';
import type { Collection, CollectionType } from '../../db/schema.js';
import type { Lang } from '../../i18n.js';
import { aiSource } from '../ai/source.js';
import type { Ctx } from '../context.js';
import { weatherSource } from '../weather/source.js';
import { immichSource } from './immich.js';

/**
 * A dynamic source: a kind of collection that fills itself instead of being filled by uploads
 * (Immich, AI pictures, a weather report). The rest of the hub only knows this interface, so a
 * new source is one object that implements it plus one entry in `dynamicSources` below.
 * See docs-site/development/sources.md.
 */
export interface DynamicSource {
  /** Stable name, used for the scheduler job and in logs. */
  id: string;
  /** The collection types this source owns (see `collectionTypes` below). */
  types: readonly CollectionType[];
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
export const dynamicSources = (): DynamicSource[] => [immichSource, aiSource, weatherSource];

/** The source behind a collection type; none for your own uploads (`manual`). */
export const sourceOf = (type: CollectionType): DynamicSource | undefined => dynamicSources().find((s) => s.types.includes(type));

/** Every valid collection type: your own uploads and whatever the sources own. */
export const collectionTypes = (): CollectionType[] => ['manual', ...dynamicSources().flatMap((s) => s.types)];
export const isCollectionType = (type: unknown): type is CollectionType => typeof type === 'string' && collectionTypes().includes(type);
