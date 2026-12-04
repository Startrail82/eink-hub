# Adding a dynamic source

A **dynamic source** is a kind of collection that fills itself, as opposed to your own uploads in the Library. Immich albums, AI pictures and the weather report are sources. They appear under **Sources** in the menu, one tab each, and a Canvas shows their collections like any other. Anything that can turn into pictures fits: a calendar, a photo from an RSS feed, values from Home Assistant.

The rest of the Hub only knows a small interface, so a new source is one object plus one entry in a list. The earlier guides cover the smaller extension points inside a source: [a weather provider](/development/weather-providers) and an image provider.

## What a source does

A source is a `DynamicSource`, defined in `apps/server/src/lib/sources/index.ts`:

| Field | Meaning |
| --- | --- |
| `id` | Stable name, used for the scheduler job and in logs. |
| `types` | The collection types it owns. Add each one to `collectionTypes` in `db/schema.ts`; the type is stored as text, so this needs no database migration. |
| `generated` | `true` when its pictures are made on demand for the Canvas's own shape (AI, weather) rather than taken from existing photos. The collection then gets **Generate now**, shows its newest picture not yet shown, and is not matched to the Canvas's orientation. |
| `background` | `true` when `refresh` takes long (minutes): Sync answers at once and the work carries on. |
| `checkConfig(config, lang)` | Optional. Throws an `HttpError` with the reason when a collection's settings could never work. |
| `refresh(ctx, collection)` | Fills the collection: on creation, on Sync and on Generate now. It never throws: a failure goes on the collection (`syncError`) and into the service log. |
| `isDue(collection, now)` | Optional. Whether the collection is stale and should be refreshed right before a Canvas picks from it. |
| `isBusy(collectionId)` | Optional. Whether a refresh is running, shown as "generating". |
| `pregenerate(ctx, now)` | Optional. Called every minute, in a job of its own: make what is needed shortly before a Canvas changes. `generationDue` in `lib/ai/generate.ts` decides when. |
| `forget(db, collectionId)` | Optional. Drops what the source keeps outside the collection when it is deleted. |

A Canvas change waits for `isDue` and `refresh` of a source that is not `generated` or `background` (a quick catch-up, such as Immich's). A source that makes pictures is never waited for: do the slow work in `pregenerate`, which runs in a job of its own.

A collection's settings live in its `config` (JSON). A picture is saved with `saveLocalUpload` and put in the collection with `addItems`, as `lib/weather/report.ts` does; `prune` drops the old ones.

## Steps

1. Choose the type name(s) the source owns (`types`). The list of valid types comes from the sources themselves (`collectionTypes()` in `lib/sources/index.ts`) and is stored as free text, so no migration is needed. Add the type to `CollectionType` in `apps/web/src/lib/api.ts` when the web app should know it.
2. Write the source in its own folder under `apps/server/src/lib/` and export a `DynamicSource`. `lib/weather/source.ts` is the smallest complete example, `lib/ai/source.ts` one that runs in the background and checks its settings, and `lib/sources/immich.ts` one that follows an outside server.
3. List it in `dynamicSources` in `lib/sources/index.ts`. The routes, the scheduler and the choice of the next picture pick it up from there.
4. In the web app, add a tab to `sources` in `apps/web/src/pages/Sources.tsx` and the texts of the type (`collectionType.<type>`) to every language. A source with settings gets a dialog like `components/WeatherReport.tsx`.
5. Add tests, with a stubbed `fetch` for anything that calls a service (see `apps/server/test/weather-report.test.ts` and `sources.test.ts`).
6. Document it for users in `docs-site/guide/`.
