# Adding a source

A **source** is a place pictures come from. Uploads, Immich, AI pictures and the weather report are sources. They are the first choice of **New collection** (the photo source), and each is set up in its own block under **Settings > Photo sources**. A source can do two things, both optional:

- **browse**: you look through it and pick single pictures for a hand-picked collection;
- **fill**: it fills an automatic collection by itself, with settings of its own (an Immich album, an AI prompt).

| Source | `browse` | `fill` |
| --- | --- | --- |
| Uploads | yes | no |
| Immich | yes | yes (albums, people, favourites, smart search, memories) |
| AI | no | yes |
| NASA picture of the day | no | yes |
| Wikimedia Commons picture of the day | no | yes |
| Weather report | no | yes (a picture of the forecast) |

A **collection** is what a Canvas shows, in two kinds: **hand-picked** (`manual`), with single pictures from any source mixed freely, and **automatic**, with exactly one source and its settings (the collection's `type` says which). Anything that can turn into pictures fits as a source: a calendar, a photo from an RSS feed, values from Home Assistant.

Several sources in one automatic collection are not supported for now: weighting them is hard (one weather picture next to a 300-photo album would almost never show), a Canvas can already mix sources with several schedules, and it would need a `collection_sources` table and per-picture source tracking. Nothing in the interface makes it impossible later: a collection is tied to its source only by its `type`.

The rest of the Hub only knows a small interface, so a new source is one object plus one entry in a list. The earlier guides cover the smaller extension points inside a source: [a weather provider](/development/weather-providers) and an image provider.

## What a source does

A source is a `Source`, defined in `apps/server/src/lib/sources/index.ts`. What it can do is a set of optional capabilities, and it has at least one:

| Field | Meaning |
| --- | --- |
| `id` | Stable name, used for the scheduler job and in logs. |
| `browse` | Present when you can look through the source and pick single pictures for a hand-picked collection (`manual`). Uploads and Immich browse. See below. |
| `fill` | Present when the source fills automatic collections by itself. See below. |
| `configured(db)` | Optional. Whether the source is set up and ready to use; shown by `GET /api/sources`. Defaults to always. |

`manual` is not the type of a source: it is the collection type of a hand-picked collection. The sources that fill own the other types.

| Source | `browse` | `fill` |
| --- | --- | --- |
| Uploads (`lib/sources/uploads.ts`) | yes | no |
| Immich (`lib/sources/immich.ts`) | yes | yes |
| AI (`lib/ai/source.ts`) | no | yes |
| NASA picture of the day (`lib/apod/source.ts`) | no | yes |
| Wikimedia Commons picture of the day (`lib/commons/source.ts`) | no | yes |
| Weather report (`lib/weather/source.ts`) | no | yes |

`browse` is a `BrowseCapability`, two functions:

| Field | Meaning |
| --- | --- |
| `items(ctx, query)` | One page of what the source has, as `{ items, nextPage }`. `query` holds `page` (from 1) and whatever else the source understands (Immich: `albumId`, `personIds`, `favorites`, `q`, `all`). Each item has an `id` (the source's own), a `name`, optional `takenAt`, `favorite` and `orientation`, and a `thumb`: the path of its thumbnail on this hub. |
| `import(ctx, ids)` | Brings the chosen pictures into the hub and returns their image ids, in order. Uploads are already pictures, so it only checks they exist; Immich saves a reference to the photo. |

`fill` is a `FillCapability`:

| Field | Meaning |
| --- | --- |
| `types` | The collection types it owns. The type is stored as text, so adding one needs no database migration. |
| `generated` | `true` when its pictures are made on demand for the Canvas's own shape (AI, weather) rather than taken from existing photos. The collection then gets **Generate now**, shows its newest picture not yet shown, and is not matched to the Canvas's orientation. |
| `showsNewest` | `true` when the newest picture is the one to see (the picture of the day): a Canvas shows the newest picture it has not shown yet, and the schedule's order does not apply (the schedule editor hides it). Always so for a `generated` source. Unlike `generated`, the pictures are still matched to the Canvas's orientation when the schedule asks for it. |
| `background` | `true` when `refresh` takes long (minutes): Sync answers at once and the work carries on. |
| `checkConfig(config, lang)` | Optional. Throws an `HttpError` with the reason when a collection's settings could never work. |
| `refresh(ctx, collection)` | Fills the collection: on creation, on Sync and on Generate now. It never throws: a failure goes on the collection (`syncError`) and into the service log. |
| `isDue(collection, now)` | Optional. Whether the collection is stale and should be refreshed right before a Canvas picks from it. |
| `isBusy(collectionId)` | Optional. Whether a refresh is running, shown as "generating". |
| `pregenerate(ctx, now)` | Optional. Called every minute, in a job of its own: make what is needed shortly before a Canvas changes. `generationDue` in `lib/ai/generate.ts` decides when. |
| `forget(db, collectionId)` | Optional. Drops what the source keeps outside the collection when it is deleted. |

A Canvas change waits for `isDue` and `refresh` of a source that is not `generated` or `background` (a quick catch-up, such as Immich's). A source that makes pictures is never waited for: do the slow work in `pregenerate`, which runs in a job of its own.

A collection's settings live in its `config` (JSON). A picture is saved with `saveLocalUpload` (which also takes its `title`, `description`, `credit` and date) and put in the collection with `addItems`, as `lib/ai/generate.ts`, `lib/apod/source.ts` and `lib/commons/source.ts` do; `prune` (`lib/collections.ts`) drops the old ones. The pictures in an automatic collection are never listed by the Uploads source.

## The API

- `GET /api/sources` lists every source: its `id`, its `capabilities` (`browse`, `fill`), the `collectionTypes` it fills and whether it is `configured`.
- `GET /api/sources/:id/items?page=1&...` is `browse.items` of that source (`400` when it cannot browse, `404` when there is no such source).
- `POST /api/sources/:id/import` with `{ ids, collectionId?, frameId?, fit?, bg? }` is `browse.import`, then adds the pictures to a hand-picked collection when `collectionId` is given and shows the first on a Canvas when `frameId` is given. It answers `{ imageIds, display }`.

Immich keeps `POST /api/immich/search` and `POST /api/immich/import` as aliases of the two generic calls, for clients that already use them.

## Steps

1. Decide what the source does: `browse`, `fill`, or both. If it fills, choose the type name(s) it owns (`fill.types`). The list of valid types comes from the sources themselves (`collectionTypes()` in `lib/sources/index.ts`) and is stored as free text, so no migration is needed. 
2. Write the source in its own folder under `apps/server/src/lib/` and export a `Source`. `lib/sources/uploads.ts` is one that only browses, `lib/ai/source.ts` one that only fills, in the background and with a settings check, `lib/sources/immich.ts` one that does both and follows an outside server, and `lib/apod/source.ts` one that downloads pictures with a title, a text and a credit.
3. List it in `sources` in `lib/sources/index.ts`. The routes, the scheduler and the choice of the next picture pick it up from there.
4. In the web app, a source is only offered once the web app knows it: `GET /api/sources` says which sources exist and whether they are set up (`configured`), and `cards` in `apps/web/src/components/NewCollection.tsx` says which of them have a step. Add the source there with its icon and texts (`sources.name.<id>` or a proper name, a `sources.card_<id>` hint, and `collectionType.<type>` for each of its types) in every language, add the type to `CollectionType` in `apps/web/src/lib/api.ts`, and render its step in `NewCollectionDialog`. A source that browses gets a picker that takes a `Picking` (see `UploadsSource` and `ImmichSource`): the same picker then also serves **Add more** in a hand-picked collection (`AddPhotosDialog`, which offers the sources that browse, plus your other collections: their pictures are already on the hub, so they are added with `POST /api/collections/:id/items` without an import). A source that fills gets a form like `AiCollectionForm` in `components/AiCollection.tsx`. Its settings, if any, go in a block of **Settings > Photo sources** (`pages/Settings.tsx`).
5. Add tests, with a stubbed `fetch` for anything that calls a service (see `apps/server/test/ai.test.ts`, `sources.test.ts` and `uploads-source.test.ts`).
6. Document it for users in `docs-site/guide/`.

## Where pictures go

Pictures from every source are rows of the `images` table. `images.source` is `local` (a file in the data folder: an upload or a picture a source made) or `immich`. The Uploads source lists the `local` pictures that no source made (`uploadsOnly` in `lib/sources/uploads.ts`), also as `GET /api/images?origin=uploads`. Only a hand-picked collection accepts single pictures: every way of adding them (`POST /api/collections/:id/items`, `POST /api/sources/:id/import` with a `collectionId`, an upload with `?collectionId=`, and `imageIds` when creating a collection) checks it with `manualCollection` (`lib/collections.ts`) before anything is imported, and answers `400 manual_only` otherwise. An automatic collection is filled by its source alone; its pictures can be copied into a hand-picked collection, and the AI source's `prune` never deletes a picture that is also in another collection. Uploading can be turned off (`uploadsEnabled`, **Settings > Photo sources > Uploads**), which also lists the space uploads take (`GET /api/settings/uploads`) and can delete them all (`DELETE /api/settings/uploads/items`).

## What is written on a picture

Every picture can carry a caption, drawn in one place: `drawCaption` in `apps/server/src/imaging/caption.ts`. A caption (`Caption`) has four parts, and each one is optional:

- `title` is the picture's name, from `images.title`.
- `text` is a few sentences about it, from `images.description`. It is cut to a few lines and ends in "…" when it doesn't fit.
- `details` is the date, place and weather that a schedule switches on, joined by " · " (`photoCaption` in `lib/images.ts`).
- `credit` is the author, copyright or licence, from `images.credit`.

The layout follows from what is there:

- With a title or a text, the caption is a **plate**: a card in the bottom-left corner, as wide as its text (at most the picture's width), with the title, the text, then the details and the credit in smaller type.
- Otherwise it is the one-line **pill** in the bottom-left corner, with the details and the credit.

Both layouts use the Canvas's label colours (`imaging/pill.ts`), including the automatic ones.

A source that knows about its pictures fills `title`, `description` and `credit` when it stores them. This is the case for the pictures of the day of NASA (`lib/apod/source.ts`), which come with an explanation and an author, and of Wikimedia Commons (`lib/commons/source.ts`), whose credit also names the licence, as the licences ask. Leave them `NULL` when the source has nothing. Only pictures that have one of these get the plate, and pictures without one keep their render hash.

## Links and menu

The menu has one entry, **Collections** (`/collections`); the open collection is in the URL (`?album=ID`). `/library` redirects there keeping `?album=`, and `/sources` and `/immich` redirect to it too. **Settings > Photo sources** is `/settings?tab=sources`.
