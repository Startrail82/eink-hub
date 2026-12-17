# Sources

A **source** is where the pictures of your collections come from. Each one is set up once, by an admin, under **Settings → Photo sources**, and then used in **Collections**.

## The sources

Settings lists them in three groups, and **New collection** offers them in the same order (with the ones that are turned off or not set up at the end): **Your photos** (Uploads, Immich, Google Photos), **Photos from the internet**, which renew themselves every day (the two pictures of the day, Unsplash), and **Made by the hub** (AI images, the weather report).

| Source | What it does | Set up | [Collections](/guide/schedules#collections) |
| --- | --- | --- | --- |
| [Uploads](/guide/uploads) | Photos you upload to the hub yourself. | Nothing: on by default. | Hand-picked |
| [Immich](/guide/immich) | Albums, people, favourites, memories and smart searches from your [Immich](https://immich.app) server. | Your Immich address and an API key. | Hand-picked and automatic |
| [Google Photos](/guide/google-photos) | The photos of an album you share by link, kept in step with the album. | An album shared by link (anyone with the link). | Automatic |
| [NASA picture of the day](/guide/apod) | NASA's astronomy picture of each day, with its title and explanation. | Nothing; an API key of its own is optional. | Automatic |
| [Wikimedia Commons picture of the day](/guide/commons) | The photo the Commons community picks each day, with its description, author and licence. | Nothing. | Automatic |
| [Unsplash](/guide/unsplash) | Free photos from [Unsplash](https://unsplash.com) by topic, collection or search, a new batch each day, with the photographer's credit. | An Unsplash Access Key. | Automatic |
| [AI images](/guide/ai-images) | Pictures drawn by an image generator from a prompt or an RSS feed. | A generator: Gemini, OpenAI, ComfyUI or another OpenAI-compatible service. | Automatic |
| [Weather report](/guide/weather-report) | A picture of the forecast, drawn shortly before a Canvas changes. | A [location](/guide/locations) and a [weather service](/guide/weather-report#weather-source), set up in its own row. | Automatic |

## Turning sources on and off

In **Settings → Photo sources** (admins only), each source is a row with its state (**Set up**, **Not set up**, **Turned off**) and a switch. Click a row to open its settings; one opens at a time. A link can open one directly, e.g. `/settings?tab=sources&source=immich`. Every source is on by default. Turn off the ones your hub does not use, and they stop being offered when creating a collection.

In **New collection** and **Add more**:

- **Admins** see every source. One that is switched off shows as **Turned off**, and one that is not set up yet as **Not set up**; both are greyed out and cannot be chosen, with a link to **Settings → Photo sources**.
- **Other users** only see the sources that are on and set up.

Turning a source off deletes nothing: its settings stay, and the collections it already filled keep their pictures and can still be shown. They are not refreshed while the source is off (no new pictures, and **Sync** or **Generate now** says the source is turned off); they catch up once it is back on. Turning **Uploads** off also stops anyone from uploading new photos.

## Send a photo by hand

Besides [schedules](/guide/schedules#schedules), you can put any picture on a Canvas right away. Open a collection (or browse a source), tap a photo and press **Send**, then pick the Canvas. The preview is exactly what the frame will receive. Choose the fit (smart crop, crop by hand, border or blurred background) and, if you like, a [label](/guide/schedules#label-on-the-photo).

If the frame is asleep, the photo is queued and shown the next time it wakes. A schedule changes the picture again at its next time.

To show a photo again, open the frame's **History** tab and tap it: the send dialog opens with that frame already picked.

Want another source? See [Adding a source](/development/sources).
