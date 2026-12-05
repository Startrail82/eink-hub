# Adding a source

A **source** is a place pictures come from. Uploads, Immich, AI pictures and the weather report are sources. A source can do two things, both optional:

- **browse**: you look through it and pick single pictures for a hand-picked collection;
- **fill**: it fills an automatic collection by itself, with settings of its own (an Immich album, an AI prompt, a weather report).

A **collection** is what a Canvas shows. It is either hand-picked (`manual`: single pictures from any source) or automatic (exactly one source with its settings; the collection's `type` says which). Anything that can turn into pictures fits as a source: a calendar, a photo from an RSS feed, values from Home Assistant.

The rest of the Hub only knows a small interface, so a new source is one object plus one entry in a list. The earlier guides cover the smaller extension points inside a source: [a weather provider](/development/weather-providers) and an image provider.

## What a source does

A source is a `Source`, defined in `apps/server/src/lib/sources/index.ts`. What it can do is a set of optional capabilities, and it has at least one:

| Field | Meaning |
| --- | --- |
| `id` | Stable name, used for the scheduler job and in logs. |
| `browse` | `true` when you can look through the source and pick single pictures for a hand-picked collection (`manual`). Uploads and Immich browse. There is no generic browse endpoint yet: each source brings its own. |
| `fill` | Present when the source fills automatic collections by itself. See below. |
| `configured(db)` | Optional. Whether the source is set up and ready to use; shown by `GET /api/sources`. Defaults to always. |

`manual` is not the type of a source: it is the collection type of a hand-picked collection. The sources that fill own the other types.

| Source | `browse` | `fill` |
| --- | --- | --- |
| Uploads (`lib/sources/uploads.ts`) | yes | no |
| Immich (`lib/sources/immich.ts`) | yes | yes |
| AI (`lib/ai/source.ts`) | no | yes |
| Weather report (`lib/weather/source.ts`) | no | yes |

`fill` is a `FillCapability`:

| Field | Meaning |
| --- | --- |
| `types` | The collection types it owns. The type is stored as text, so adding one needs no database migration. |
| `generated` | `true` when its pictures are made on demand for the Canvas's own shape (AI) rather than taken from existing photos. The collection then gets **Generate now**, shows its newest picture not yet shown, and is not matched to the Canvas's orientation. |
| `background` | `true` when `refresh` takes long (minutes): Sync answers at once and the work carries on. |
| `checkConfig(config, lang)` | Optional. Throws an `HttpError` with the reason when a collection's settings could never work. |
| `refresh(ctx, collection)` | Fills the collection: on creation, on Sync and on Generate now. It never throws: a failure goes on the collection (`syncError`) and into the service log. |
| `isDue(collection, now)` | Optional. Whether the collection is stale and should be refreshed right before a Canvas picks from it. |
| `isBusy(collectionId)` | Optional. Whether a refresh is running, shown as "generating". |
| `pregenerate(ctx, now)` | Optional. Called every minute, in a job of its own: make what is needed shortly before a Canvas changes. `generationDue` in `lib/ai/generate.ts` decides when. |
| `forget(db, collectionId)` | Optional. Drops what the source keeps outside the collection when it is deleted. |

A Canvas change waits for `isDue` and `refresh` of a source that is not `generated` or `background` (a quick catch-up, such as Immich's). A source that makes pictures is never waited for: do the slow work in `pregenerate`, which runs in a job of its own.

A collection's settings live in its `config` (JSON). A picture is saved with `saveLocalUpload` and put in the collection with `addItems`, as `lib/weather/report.ts` does; `prune` drops the old ones.

## Asking what sources there are

`GET /api/sources` lists every source: its `id`, its `capabilities` (`browse`, `fill`), the `collectionTypes` it fills and whether it is `configured`.

## Steps

1. Decide what the source does: `browse`, `fill`, or both. If it fills, choose the type name(s) it owns (`fill.types`). The list of valid types comes from the sources themselves (`collectionTypes()` in `lib/sources/index.ts`) and is stored as free text, so no migration is needed. 
2. Write the source in its own folder under `apps/server/src/lib/` and export a `Source`. `lib/sources/uploads.ts` is one that only browses, `lib/weather/source.ts` the smallest one that only fills, `lib/ai/source.ts` one that only fills in the background and checks its settings, and `lib/sources/immich.ts` one that does both and follows an outside server.
3. List it in `sources` in `lib/sources/index.ts`. The routes, the scheduler and the choice of the next picture pick it up from there.
4. In the web app, add a tab to `sources` in `apps/web/src/pages/Sources.tsx` and the texts of the type (`collectionType.<type>`) to every language, and add the type to `CollectionType` in `apps/web/src/lib/api.ts`. A source with settings gets a dialog like `components/AiCollection.tsx`.
5. Add tests, with a stubbed `fetch` for anything that calls a service (see `apps/server/test/ai.test.ts` and `sources.test.ts`).
6. Document it for users in `docs-site/guide/`.
