# NASA picture of the day

A **picture of the day** collection fills itself with NASA's [Astronomy Picture of the Day](https://science.nasa.gov/apod/): every day a new photo of the sky, with its title, a short explanation by an astronomer and its author. The Hub can draw these on the picture as a card.

## 1. Make the collection

Open **Collections**, press **New collection** and pick **NASA APOD**. Nothing has to be set up first.

| Setting | What it does |
| --- | --- |
| **Which pictures** | **Today's**: every day NASA's newest picture is added. **Random days**: every day the picture of a random day of the archive (since 1995) is added. |
| **On video days, a random one from the archive** | With **Today's** only. Off: a video day keeps the last picture. On: the picture of a random day of the archive is added in its place, once for that day. |
| **Pictures to keep** | How many pictures the collection keeps (7 by default); `0` keeps them all. The oldest are deleted from the Hub unless another collection has them; the one a Canvas is showing stays until it changes. |

The first picture arrives as soon as the collection is made. Then the Hub asks NASA again right before a Canvas changes: once a day, and for today's picture also every few hours, since NASA's day starts in US Eastern time. **Sync** asks at once.

Some days are a video instead of a picture. Those days are skipped: the last picture stays, or a random day of the archive comes in its place when that option is on.

Each picture is downloaded at up to 3200 pixels on its longest side: enough for any Canvas, and a few MB at most (some originals are tens of thousands of pixels wide).

### Where the pictures come from

Today's picture is read from the feed of the [APOD site](https://science.nasa.gov/apod/), which needs no key and has no limit. Random days are asked of NASA's [APOD API](https://api.nasa.gov/), which has the whole archive. When one of them does not answer, the Hub uses the other: today's picture from the API, or a random day of the last 30 from the feed.

A Canvas always shows the newest picture it has not shown yet, so the schedule has no **Order** for this collection. Once it has shown them all (a schedule that changes several times a day), it picks one of the kept pictures at random. **Only pictures that suit the Canvas** works as for any other collection.

## 2. Show the title and the explanation

Turn on **Title and text** (under the label options) when you send a picture to a Canvas, or in the [schedule](/guide/schedules) you create for this collection. The Canvas then shows the picture with a card in the bottom-left corner: the title, the explanation (cut to a few lines) and the author. Without that option, the picture is shown on its own.

## An API key of its own

Only the API needs a key, so this matters for **Random days** (and for today's picture when the site's feed is down). Without a key of its own, the Hub calls the API with `DEMO_KEY`, a shared trial key with a low limit per address (NASA allows only a few calls an hour with it). If NASA answers that the limit is used up, the collection shows it and the Logs page records it.

For more, get a free key at [api.nasa.gov](https://api.nasa.gov/) and paste it in **Settings > Photo sources > Picture of the day (NASA)**. The key is stored on the Hub and never shown again. **Remove key** goes back to `DEMO_KEY`.

## Credits

The pictures, titles and explanations come from [APOD](https://science.nasa.gov/apod/), by NASA and Michigan Technological University. Many pictures are by their authors and are not public domain: the author shown on the card is the one APOD gives. Keep them for your own frames.
