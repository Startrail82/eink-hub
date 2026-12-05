# Adding a source

A **source** is a place pictures come from. Uploads, Immich, AI pictures and the weather report are sources. They appear under the **Sources** tab of **Collections + Sources** in the menu, one tab each. Anything that can turn into pictures fits: a calendar, a photo from an RSS feed, values from Home Assistant.

Sources and collections are two different things:

- A **source** is where pictures come from. It can do two things, both optional:
  - **pick**: you browse it and pick single pictures for a hand-picked collection;
  - **fill**: it fills an automatic collection by itself, with settings of its own (an Immich album, an AI prompt, a weather report).
- A **collection** is what a Canvas shows, in two kinds:
  - **hand-picked** (`manual`): single pictures from any source, mixed freely;
  - **automatic**: exactly one source with its settings. The collection's `type` says which source and which kind.

| Source | Picks | Fills |
| --- | --- | --- |
| Uploads | yes | no |
| Immich | yes | yes (albums, people, favourites, smart search, memories) |
| AI | no | yes |
| Weather report | no | yes |

A source has to do at least one of the two. Several sources in one automatic collection are not supported for now: weighting them is hard (one weather picture next to a 300-photo album would almost never show), a Canvas can already mix sources with several schedules, and it would need a `collection_sources` table and per-picture source tracking. Nothing in the interface makes it impossible later: a collection is tied to its source only by its `type`.

The rest of the Hub only knows a small interface, so a new source is one object plus one entry in a list. The earlier guides cover the smaller extension points inside a source: [a weather provider](/development/weather-providers) and an image provider.

## What a source does

A source is a `DynamicSource`, defined in `apps/server/src/lib/sources/index.ts`:

| Field | Meaning |
| --- | --- |
| `id` | Stable name, used for the scheduler job and in logs. |
| `types` | The automatic collection types it owns. Leave it empty for a source that only picks (Uploads). The type is stored as text, so adding one needs no database migration. |
| `pick` | `true` when you can browse the source and pick single pictures for a hand-picked collection. The pictures are then ordinary pictures in the `images` table, so any hand-picked collection can hold them. |
| `generated` | `true` when its pictures are made on demand for the Canvas's own shape (AI, weather) rather than taken from existing photos. The collection then gets **Generate now**, shows its newest picture not yet shown, and is not matched to the Canvas's orientation. |
| `background` | `true` when `refresh` takes long (minutes): Sync answers at once and the work carries on. |
| `checkConfig(config, lang)` | Optional. Throws an `HttpError` with the reason when a collection's settings could never work. |
| `refresh(ctx, collection)` | Fills an automatic collection: on creation, on Sync and on Generate now. It never throws: a failure goes on the collection (`syncError`) and into the service log. |
| `isDue(collection, now)` | Optional. Whether the collection is stale and should be refreshed right before a Canvas picks from it. |
| `isBusy(collectionId)` | Optional. Whether a refresh is running, shown as "generating". |
| `pregenerate(ctx, now)` | Optional. Called every minute, in a job of its own: make what is needed shortly before a Canvas changes. `generationDue` in `lib/ai/generate.ts` decides when. |
| `forget(db, collectionId)` | Optional. Drops what the source keeps outside the collection when it is deleted. |

`fillsCollections(source)` tells whether a source owns automatic collection types. A source that only picks has no `refresh` work and needs none of the optional functions.

A Canvas change waits for `isDue` and `refresh` of a source that is not `generated` or `background` (a quick catch-up, such as Immich's). A source that makes pictures is never waited for: do the slow work in `pregenerate`, which runs in a job of its own.

A collection's settings live in its `config` (JSON). A picture is saved with `saveLocalUpload` and put in the collection with `addItems`, as `lib/weather/report.ts` does; `prune` drops the old ones.

## Steps

1. Decide what the source does: pick, fill, or both. Choose the type name(s) it owns (`types`) if it fills. The list of valid types comes from the sources themselves (`collectionTypes()` in `lib/sources/index.ts`) and is stored as free text, so no migration is needed. Add the type to `CollectionType` in `apps/web/src/lib/api.ts` when the web app should know it.
2. Write the source in its own folder under `apps/server/src/lib/` and export a `DynamicSource`. `lib/sources/uploads.ts` is one that only picks, `lib/weather/source.ts` the smallest one that only fills, `lib/ai/source.ts` one that only fills in the background and checks its settings, and `lib/sources/immich.ts` one that does both and follows an outside server.
3. List it in `dynamicSources` in `lib/sources/index.ts`. The routes, the scheduler and the choice of the next picture pick it up from there.
4. In the web app, add a tab to `sources` in `apps/web/src/pages/Sources.tsx` and the texts of the source and of each of its types (`sources.name.<id>`, `collectionType.<type>`) to every language. A source that fills gets a dialog like `components/WeatherReport.tsx`. A source that picks gets a browser with an **add to a collection** action: use `useTarget` and `TargetBanner` (`components/PickTarget.tsx`) so the pictures go straight into the collection you came from, and add its id to `pickSources` in `pages/Library.tsx` so a hand-picked collection offers **Add from a source**.
5. Add tests, with a stubbed `fetch` for anything that calls a service (see `apps/server/test/weather-report.test.ts`, `sources.test.ts` and `uploads-source.test.ts`).
6. Document it for users in `docs-site/guide/`.

## Where pictures go

Pictures from every source are rows of the `images` table. `images.source` is `local` (a file in the data folder: an upload or a picture a source made) or `immich`. The Uploads source lists the `local` pictures that no source made: `GET /api/images?origin=uploads`. Only a hand-picked collection accepts single pictures (`POST /api/collections/:id/items`); an automatic collection is filled by its source alone.

## Links and menu

The menu has one entry, **Collections + Sources** (`/collections`). The tab, the source, the open collection and the collection being picked for are in the URL: `?tab=sources`, `?source=uploads|immich|ai|weather`, `?album=ID`, `?target=ID`. `/library`, `/sources` and `/immich` redirect there.
