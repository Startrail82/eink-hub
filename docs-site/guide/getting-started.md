# Getting started

E-Ink Hub keeps your photos, renders them for each frame and delivers them on a schedule. It runs as a single container with a web UI.

1. **Install it** with [Docker](/guide/docker) or on [Unraid](/guide/unraid), and open it ([Accessing the hub](/guide/access)).
2. **Add a frame**, **send a photo** and **set the locations**, below.
3. **Add photos** from a [source](/guide/sources) and let a [schedule](/guide/schedules) rotate them.

## Add a frame

**Canvas → Add Canvas** offers:

- **Search the network** for BLOOMIN8 frames (wake them first by pressing the button on the back).
- **Add manually**, choosing the kind of frame:
  - **BLOOMIN8**: by IP address.
  - **SwitchBot**: with your SwitchBot token and secret. See [SwitchBot](/devices/switchbot).
  - **TRMNL**: by MAC address. See [TRMNL firmware](/devices/trmnl).
  - **DIY frame**: you get an endpoint and a token for your firmware. See [Build your own](/diy/).
  - **Simulated Canvas**: a virtual frame inside the hub, for trying things out without hardware.

You also choose how the frame hangs, **portrait** or **landscape** (a DIY frame takes it from the width and height you give it). You can change it later in the frame's **Settings**.

The first time a frame connects it shows a welcome picture with a QR code that opens the hub, laid out for the way the frame hangs. If you change the orientation while the welcome picture is on screen, the hub sends it again the right way round.

![Adding a simulated Canvas: Add Canvas, Add Canvas manually, Simulated Canvas, landscape, a name](/screenshots/add-canvas.gif)

## Send a photo

In **Collections**, press **New collection**, choose **Uploads** and upload some photos (or choose [Immich](/guide/immich) to pick them from there). Open a photo and press **Send**. The preview is exactly what the frame will receive.

If the frame is asleep, the photo is queued and shown the next time it wakes.

To show a photo again, open the frame's **History** tab and tap it: the send dialog opens with that frame already picked.

### Fit

You can let the hub find the subject (smart crop), crop by hand, fit with a border or fit on a blurred background.

### Label on the photo

Switch on **Date**, **Place** and/or **Weather** to add a small label in the bottom-left corner with when and where it was taken, or the [weather](#weather) at the Canvas, as a [schedule can](/guide/schedules#label-on-the-photo).

The colours and the opacity of that label are set per Canvas, under **Settings → Label colours**. It is white and solid by default; a see-through label can look slightly grainy on a colour e-ink panel. With **Automatic colours** the hub looks at the photo where the label goes and draws a light label over dark areas and a dark one over light areas, tinted with the photo's own tone (plain white or black on frames the hub dithers to a few colours).

## Set the hub & Canvas locations

The location is used for the [weather](#weather), for the `{place}` of [AI prompts](/guide/ai-images#placeholders), and to leave out the home country in photo labels.

### Hub location

Under **Settings → Location**, search for your town or city, enter coordinates, or press **Use my location** (only offered when the hub is opened over https). The search runs on the hub, in a built-in list of places with at least 1000 people ([GeoNames](https://www.geonames.org), CC BY 4.0): nothing is sent to an outside service. The country of that place is the home country that photo labels can leave out.

Hubs that only had a home country keep it until you pick a location.

### Canvas location

A Canvas that hangs somewhere else, for example a frame at work in another town, can have its own location, under the Canvas's **Settings → Location**. Features that need a place take the Canvas's location when it has one, otherwise the hub's.

## Weather

The hub can fetch the weather for a place and use it wherever a picture, a label or a prompt needs it. It does not depend on AI: any feature can use it.

### Where it comes from

Under **Settings > Weather** you choose the weather source for the whole hub. There are two:

| Source | Account | Notes |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) (default) | None | Free, no key. [Weather data by Open-Meteo.com](https://open-meteo.com/), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [OpenWeatherMap](https://openweathermap.org/api/one-call-4) | API key with the **One Call API** subscription | 1,000 calls a day free, pay per call above that. The hub uses [One Call 4.0](https://openweathermap.org/api/one-call-4) and, when the key is refused there, [One Call 3.0](https://openweathermap.org/api/one-call-3), and keeps to whichever works. With 4.0 a forecast takes about five calls (now, three pages of hours, the days), with 3.0 one call; the hub keeps it 15 minutes per place, so at most about 480 calls a day for one place. Set a daily limit in your OpenWeatherMap account so it never charges. |

A source that needs an API key shows a field for it. The key is saved on the hub, never sent back to the browser, and forgotten when you choose another source.

**Test connection** asks the chosen source right away with the key you typed, before you save it (or with the saved key, when it is for that same source), and says whether it answers: "Connected to OpenWeatherMap: 11° now in Lasarte", or why not, such as a key without the One Call API subscription. It asks for the hub location, or for Greenwich before you set one.

Below the choice the hub shows the weather it gets for your hub location right now, so you can see at once that the source works. If nothing shows, check that a [location](#hub-location) is set.

### Which place

The weather is for the Canvas's location when it has one, otherwise the hub's (see [locations](#set-the-hub-canvas-locations)).

### What it gives

For a place the hub knows the weather now, hour by hour for the next two days, and a summary per day (lowest and highest temperature, chance of rain, sunrise and sunset). A feature can ask for the weather now or a number of hours ahead, up to 47. The forecast is kept for 15 minutes per place, so several Canvases do not ask the service again and again.

### Weather on the photo

The weather can go in the label at the bottom left of a picture, next to the date and the place. Switch on **Weather** under **Label on the photo**, in a [schedule](/guide/schedules#label-on-the-photo) or when you send a picture to a Canvas, and choose what it shows:

- **Sky icon**: an icon for the sky at that moment (sun or moon, clouds, fog, drizzle, rain, snow, thunderstorm), before the temperatures. It is drawn in the label's text colour, like the icons of the hub.
- **Low and high**: the day's lowest and highest temperature.
- **Chance of rain**: the day's highest chance of rain.
- **Weather in (hours)**: 0 for the moment the picture changes, or up to 47 hours later. Low, high and rain are those of the day of that moment, so this picks the day: a Canvas that changes at 22:00 with 10 hours shows tomorrow, and the label starts with "Tomorrow:" (or the weekday after that).

Under the options the hub shows how the weather part would read right now; when sending, **Preview** shows the whole picture with its label. A picture keeps the weather of when it was made: a schedule that changes once a day shows that morning's forecast all day. If there is no location or the weather source does not answer, the picture goes out without the weather.

### Weather in AI prompts

The prompt of an [AI collection](/guide/ai-images#placeholders) can use the weather too: `{condition}`, `{temperature}`, `{daypart}`, `{sunrise}` and `{sunset}` are filled in when each picture is made, for the location of the Canvas showing it, at the moment the picture is made for (now, or a number of hours ahead). `{place}` names that location.

Want another weather source? See [Adding a weather provider](/development/weather-providers).

## Rotate photos automatically

Give each frame a collection and a schedule under **Schedule**. See [Collections & schedules](/guide/schedules).

## When something fails

**Logs** in the menu (admins only) has two views, with the same tools: filters, a search field, **Download** and **Clear**.

### Hub log

The hub's own log, live: the last 2000 lines since it started, filtered by level, Canvas and text. Warnings and errors stand out, and the structured data of a line folds under it. **Clear** empties what the page shows; `hub.log` in the data folder keeps everything.

### Service errors

Every failure of an outside service (Immich, a Canvas, SwitchBot, the AI image service, the weather source) from the last 30 days, with what the hub was doing, which Canvas or collection it was for, and the message in your language. The service's own answer (status, body) folds under **Technical detail**. The same failure repeated within a day shows once, with a count. These are kept in the hub's database, so they survive a restart. A Canvas that is asleep is not a failure, so it does not appear here.

### Reporting a problem

Press **Download** in each view and attach the files to the issue. They start with the hub's version, and service errors come out in English whatever language the page is in, with the filters you chose.
