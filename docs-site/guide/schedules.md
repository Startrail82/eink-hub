# Collections & schedules

## Collections

A collection is a set of photos a frame rotates through. They are all under **Collections** in the menu. **New collection** starts by asking where the photos come from (the [source](/guide/sources): **Uploads**, **Immich** or **AI images**), or makes an empty one you fill later.

A collection is one of two kinds:

- **Hand-picked**: single pictures from any source, mixed freely: photos you upload, photos from [Immich](/guide/immich), and so on. In the collection, press **Upload** or **Add more**: pick photos from Uploads, Immich, or any of your other collections (AI ones included). From any collection, even an automatic one, select pictures and press **Add to collection…** to copy them into a hand-picked collection; they stay where they were too.
- **Automatic**: filled by one source with its own settings, such as an Immich album, person, favourites, smart search or "on this day" (captioned "X years ago today"), or an [AI prompt](/guide/ai-images). It stays in sync by itself. An automatic collection has exactly one source.

To rename a collection, open it and click its name.

## Schedules

A frame can have one or more schedules. Each one has its own collection and timing:

- **Every N hours** (1, 3, 6 or 12), optionally only between active hours (e.g. 08:00 to 22:00).
- **Every N days / weeks** at a time, **monthly** on a day, or a **cron** expression.
- **Order**: random (avoiding recent repeats), sequential or newest first.
- **Only pictures that suit the Canvas** (optional): on a portrait Canvas only upright pictures are chosen, on a landscape Canvas only wide ones. Square pictures suit both, and pictures of unknown size are kept. If none fit, all pictures are used, so the Canvas never stops changing. It works for every kind of collection and is set per schedule, so the same library can be filtered on one Canvas and not on another.

To pause a schedule without losing it, open it and turn off **Rotation enabled** at the top of the form; you can still send photos by hand meanwhile. Deleting a schedule is also done from its form.

Changes less than 12 hours apart cost battery on battery-powered frames; the form warns you. Twice a day, 12 hours apart, is fine.

![A new schedule: the Canvas, the collection, when it changes and a date label](/screenshots/add-schedule.gif)

### Several schedules on one frame

Add as many schedules as you like to a frame, for example one collection in the morning and another in the evening. Every schedule changes the picture on its own, at its own time, with its own collection, order, fit and active hours. Collections that fill themselves with new pictures ([AI images](/guide/ai-images), the pictures of the day of [NASA](/guide/apod) and [Wikimedia Commons](/guide/commons)) have no order: the Canvas always shows the newest picture it has not shown yet. Nothing has to be "active" at a given moment: whichever schedule comes up changes the picture, and the picture stays until the next change of any schedule.

- Two schedules of the same frame can't change at exactly the same minute (for example `0 20 * * *` twice). The form says which schedule it clashes with while you pick the time, and Save stays off until you change it.
- Two schedules that change less than 12 hours apart are allowed, but the form shows the same battery warning as you pick the time, naming the other schedule. `0 7 * * *` and `0 19 * * *` get no warning; `0 7 * * *` and `20 7 * * *` do.
- Paused schedules don't take part in the comparison. Resuming one that would clash is refused.
- Hourly schedules are compared by their projected times, so for those the check is approximate.

### Week overview

The **Schedule** page has a **Week view** next to the list of schedules (and every frame's page shows it below its schedules). It lists, per day, at what time the frame changes and to which collection, for the coming seven days. Each change links to its collection in **Collections**, and on the **Schedule** page the frame's name links to the frame.

## Label on the photo

A schedule can draw a small label in the bottom-left corner of each photo. Under **Label on the photo**, switch on any of these:

- **Date**: the date it was taken ("X years ago today" for *On this day*).
- **Place**: the city and country where it was taken, from the photo's GPS data. For [Immich](/guide/immich) photos it is the place Immich shows. For photos uploaded to the hub, the hub looks up the nearest town in a built-in list of places ([GeoNames](https://www.geonames.org), CC BY 4.0), with no Immich or internet needed. Photos without GPS data have no place.
- **Weather**: the [weather](/guide/locations#weather) at the Canvas's location when the photo changes, with the options below.
- **Title and text**: the picture's title, a few lines about it and who made it, for pictures whose source gives them (like a picture of the day). They are drawn as a card in the bottom-left corner, with the date, place and weather underneath. Pictures without a title or text keep the small label. This option is off by default.

With the first three on, the label reads like `6 October 2019 · Rome, Italy · low 2°, high 10° · 80% rain`. With none, there is no label. The same options are offered when you [send a photo by hand](/guide/sources#send-a-photo-by-hand).

### Weather in the label

With **Weather** on, choose what it shows:

- **Sky icon**: an icon for the sky at that moment (sun or moon, clouds, fog, drizzle, rain, snow, thunderstorm), before the temperatures. It is drawn in the label's text colour, like the icons of the hub.
- **Low and high**: the day's lowest and highest temperature.
- **Chance of rain**: the day's highest chance of rain.
- **Weather in (hours)**: 0 for the moment the picture changes, or up to 47 hours later. Low, high and rain are those of the day of that moment, so this picks the day: a Canvas that changes at 22:00 with 10 hours shows tomorrow, and the label starts with "Tomorrow:" (or the weekday after that).

Under the options the hub shows how the weather part would read right now. A picture keeps the weather of when it was made: a schedule that changes once a day shows that morning's forecast all day. If there is no location or the weather source does not answer, the picture goes out without the weather.

### Label colours

The colours and the opacity of the label, and of the title and text card, are set per Canvas, under **Settings → Label colours**. It is white and solid by default; a see-through label can look slightly grainy on a colour e-ink panel. With **Automatic colours** the hub looks at the photo where the label goes and draws a light label over dark areas and a dark one over light areas, tinted with the photo's own tone (plain white or black on frames the hub dithers to a few colours). Text on pictures is drawn in the hub's own typeface, Manrope. Text on pictures is drawn in the hub's own typeface, Manrope.

With **Place** on, **Leave out the home country** shows only the city for photos taken in the country of the Canvas's location. That is the hub's location from *Settings → Location*, or the Canvas's own one if you set it under the Canvas's *Settings → Location*.

## How each frame gets the next photo

| Frame | What happens at each change |
| --- | --- |
| BLOOMIN8, push mode | The hub uploads the photo (waking the frame over Bluetooth if you enabled auto-wake). |
| BLOOMIN8, pull mode | The frame wakes at the time the hub gave it, downloads the photo and sleeps until the next change. |
| SwitchBot | The hub sends the photo to SwitchBot's cloud; the frame picks it up on its next check-in. |
| TRMNL / DIY | The frame wakes on its own timer. In each reply the hub tells it how long to sleep: until the next change, but never longer than its *longest sleep* setting, so photos sent by hand don't wait for tomorrow. Outside active hours it sleeps right through. |

**Next** on a frame's page runs the schedule now, and the schedule carries on from there.
