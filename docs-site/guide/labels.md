# Label on the photo

The hub can draw a small label in the bottom-left corner of a photo. It is offered in two places, with the same options:

- In a [schedule](/guide/schedules#schedules), under **Label on the photo**: every photo the schedule shows gets it.
- When you [send a photo by hand](/guide/sending#send-a-photo-by-hand): only that photo gets it.

## What it shows

Switch on any of these:

- **Date**: the date it was taken ("X years ago today" for *On this day*).
- **Place**: the city and country where it was taken, from the photo's GPS data. For [Immich](/guide/immich) photos it is the place Immich shows. For photos uploaded to the hub, the hub looks up the nearest town in a built-in list of places ([GeoNames](https://www.geonames.org), CC BY 4.0), with no Immich or internet needed. Photos without GPS data have no place.
- **Weather**: the [weather](/guide/weather-report#weather-source) at the Canvas's location when the photo changes, with the options below.
- **Title and text**: the picture's title, a few lines about it and who made it, for pictures whose source gives them (like a picture of the day). They are drawn as a card in the bottom-left corner, with the date, place and weather underneath. Pictures without a title or text keep the small label. This option is off by default.

With the first three on, the label reads like `6 October 2019 · Rome, Italy · low 2°, high 10° · 80% rain`. With none, there is no label.

## Weather in the label

With **Weather** on, choose what it shows:

- **Sky icon**: an icon for the sky at that moment (sun or moon, clouds, fog, drizzle, rain, snow, thunderstorm), before the temperatures. It is drawn in the label's text colour, like the icons of the hub.
- **Low and high**: the day's lowest and highest temperature.
- **Chance of rain**: the day's highest chance of rain.
- **Weather in (hours)**: 0 for the moment the picture changes, or up to 47 hours later. Low, high and rain are those of the day of that moment, so this picks the day: a Canvas that changes at 22:00 with 10 hours shows tomorrow, and the label starts with "Tomorrow:" (or the weekday after that).

Under the options the hub shows how the weather part would read right now. A picture keeps the weather of when it was made: a schedule that changes once a day shows that morning's forecast all day. If there is no location or the weather source does not answer, the picture goes out without the weather.

## Label colour

The label, and the title and text when they are shown, sit in the bottom-left corner over a veil that darkens the bottom of the picture and fades out upwards. It is at 75% where the text is, and how far up it reaches follows the text: a one-line date takes a thin band, a title with a few lines of text more. On a colour e-ink panel the veil turns into a fine dot pattern, like the rest of the photo.

Its colour is set per Canvas, under **Settings → Label colour**:

- **Black** (the default): a dark veil with white text.
- **White**: a light veil with dark text.
- **Automatic**: the hub looks at the photo under the label. Over dark areas it draws a dark veil in the photo's own tone with light text, over bright ones (snow, sand, sky) a light veil with dark text. On frames the hub dithers to a few colours, plain black or white.

Text on pictures is drawn in the hub's own typeface, Manrope.

## Home country

With **Place** on, **Leave out the home country** shows only the city for photos taken in the country of the Canvas's location. That is the [hub's location](/guide/locations#hub-location), or the [Canvas's own one](/guide/locations#canvas-location) if it has one.
