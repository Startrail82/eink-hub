# Getting started

E-Ink Hub keeps your photos, renders them for each frame and changes them on a schedule. It runs as a single container with a web UI.

1. **Install it** with [Docker](/guide/docker) or on [Unraid](/guide/unraid), and open it ([Accessing the hub](/guide/access)).
2. **Add a frame**, **fill a collection** and **give the frame a schedule**, below.
3. **Set the locations** so labels and pictures can use the place and the weather.

## Add a frame

**Canvas → Add Canvas** offers:

- **Search the network** for BLOOMIN8 frames (wake them first by pressing the button on the back). See [BLOOMIN8](/devices/bloomin8).
- **Add manually**, choosing the kind of frame:
  - **BLOOMIN8**: by IP address. See [BLOOMIN8](/devices/bloomin8).
  - **SwitchBot**: with your SwitchBot token and secret. See [SwitchBot](/devices/switchbot).
  - **TRMNL**: by MAC address. See [TRMNL firmware](/devices/trmnl).
  - **DIY frame**: you get an endpoint and a token for your firmware. See [Build your own](/diy/).
  - **Simulated Canvas**: a virtual frame inside the hub, for trying things out without hardware.

You also choose how the frame hangs, **portrait** or **landscape** (a DIY frame takes it from the width and height you give it). You can change it later in the frame's **Settings**.

The first time a frame connects it shows a welcome picture with a QR code that opens the hub, laid out for the way the frame hangs. If you change the orientation while the welcome picture is on screen, the hub sends it again the right way round.

![Adding a simulated Canvas: Add Canvas, Add Canvas manually, Simulated Canvas, landscape, a name](/screenshots/add-canvas.gif)

## Collections & schedules

The hub is made for frames that change by themselves: you put photos in **collections**, and a **schedule** tells each frame which collection to show and when to change.

### Collections

A collection is a set of photos a frame rotates through, under **Collections** in the menu. **New collection** asks where the photos come from, the [source](/guide/sources):

- **Uploads**: photos you upload yourself. The quickest way to start: choose it and drop some photos.
- **Immich**: albums, people, favourites or searches from your [Immich](/guide/immich) server, kept in sync.
- **AI images**: pictures [drawn by an image generator](/guide/ai-images) from a prompt or an RSS feed.

A collection is either **hand-picked** (single photos from any source, mixed) or **automatic** (filled and kept in sync by one source). See [Collections](/guide/schedules#collections).

You can also put any photo on a frame right away: tap it and press **Send**. See [Send a photo by hand](/guide/sources#send-a-photo-by-hand).

### Schedules

Under **Schedule**, give each frame a collection and when to change: every few hours, every day at a time, weekly, monthly or with a cron expression, in random, sequential or newest-first order. A frame can have several schedules, for example one collection in the morning and another in the evening. A schedule can also draw a small label on each photo with its date, place and the weather.

See [Collections & schedules](/guide/schedules) for all the options.

![A new schedule: the Canvas, the collection, when it changes and a date label](/screenshots/add-schedule.gif)

## Set the hub & Canvas locations

The location is used for the [weather](#weather), for the `{place}` of [AI prompts](/guide/ai-images#placeholders), and to leave out the home country in photo labels.

### Hub location

Under **Settings → Location**, search for your town or city, enter coordinates, or press **Use my location** (only offered when the hub is opened over https). The search runs on the hub, in a built-in list of places with at least 1000 people ([GeoNames](https://www.geonames.org), CC BY 4.0): nothing is sent to an outside service. The country of that place is the home country that photo labels can leave out.

Hubs that only had a home country keep it until you pick a location.

### Canvas location

A Canvas that hangs somewhere else, for example a frame at work in another town, can have its own location, under the Canvas's **Settings → Location**. Features that need a place take the Canvas's location when it has one, otherwise the hub's.

## Weather

The hub fetches the weather for the Canvas's location (or the hub's) and uses it in the [label on the photo](/guide/schedules#weather-in-the-label) and in [AI prompts](/guide/ai-images#placeholders). It knows the weather now, hour by hour for the next two days, and per day (low and high, chance of rain, sunrise and sunset), and keeps each forecast 15 minutes per place.

Choose the source for the whole hub under **Settings > Weather**:

| Source | Account | Notes |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) (default) | None | Free, no key. [Weather data by Open-Meteo.com](https://open-meteo.com/), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [OpenWeatherMap](https://openweathermap.org/api/one-call-4) | API key with the **One Call API** subscription | 1,000 calls a day free, pay per call above that. The hub uses [One Call 4.0](https://openweathermap.org/api/one-call-4), or [3.0](https://openweathermap.org/api/one-call-3) when the key is refused there: at most about 480 calls a day for one place. Set a daily limit in your OpenWeatherMap account so it never charges. |

A key is saved on the hub, never sent back to the browser, and forgotten when you choose another source. **Test connection** tries the source with the key you typed before you save it, and below the choice the hub shows the weather it gets for your hub location right now. If nothing shows, check that a [location](#hub-location) is set.

Want another weather source? See [Adding a weather provider](/development/weather-providers).

## When something fails

**Logs** in the menu (admins only) has two views, with the same tools: filters, a search field, **Download** and **Clear**.

### Hub log

The hub's own log, live: the last 2000 lines since it started, filtered by level, Canvas and text. Warnings and errors stand out, and the structured data of a line folds under it. **Clear** empties what the page shows; `hub.log` in the data folder keeps everything.

### Service errors

Every failure of an outside service (Immich, a Canvas, SwitchBot, the AI image service, the weather source) from the last 30 days, with what the hub was doing, which Canvas or collection it was for, and the message in your language. The service's own answer (status, body) folds under **Technical detail**. The same failure repeated within a day shows once, with a count. These are kept in the hub's database, so they survive a restart. A Canvas that is asleep is not a failure, so it does not appear here.

### Reporting a problem

Press **Download** in each view and attach the files to the issue. They start with the hub's version, and service errors come out in English whatever language the page is in, with the filters you chose.
