# Weather

The Hub can fetch the weather for a place and use it wherever a picture, a label or a prompt needs it. It does not depend on AI: any feature can use it.

## Where it comes from

Under **Settings > Weather** you choose the weather source for the whole Hub. There are two:

| Source | Account | Notes |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) (default) | None | Free, no key. [Weather data by Open-Meteo.com](https://open-meteo.com/), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [OpenWeatherMap](https://openweathermap.org/api/one-call-4) | API key with the **One Call API** subscription | 1,000 calls a day free, pay per call above that. The Hub uses [One Call 4.0](https://openweathermap.org/api/one-call-4) and, when the key is refused there, [One Call 3.0](https://openweathermap.org/api/one-call-3), and keeps to whichever works. With 4.0 a forecast takes about five calls (now, three pages of hours, the days), with 3.0 one call; the Hub keeps it 15 minutes per place, so at most about 480 calls a day for one place. Set a daily limit in your OpenWeatherMap account so it never charges. |

A source that needs an API key shows a field for it. The key is saved on the Hub, never sent back to the browser, and forgotten when you choose another source.

**Test connection** asks the chosen source right away with the key you typed, before you save it (or with the saved key, when it is for that same source), and says whether it answers: "Connected to OpenWeatherMap: 11° now in Lasarte", or why not, such as a key without the One Call API subscription. It asks for the hub location, or for Greenwich before you set one.

Below the choice the Hub shows the weather it gets for your hub location right now, so you can see at once that the source works. If nothing shows, check that a location is set under **Settings > Location**.

## Which place

The weather is for the **hub location** (Settings > Location): a town or city from the offline place list, or coordinates you enter. A Canvas can have its own location in its settings, for example a frame at work in another town. Features that use the weather take the Canvas's location when it has one, otherwise the hub's.

## What it gives

For a place the Hub knows the weather now, hour by hour for the next two days, and a summary per day (lowest and highest temperature, chance of rain, sunrise and sunset). A feature can ask for the weather now or a number of hours ahead, up to 47. The forecast is kept for 15 minutes per place, so several Canvases do not ask the service again and again.

## On the photo

The weather can go in the label at the bottom left of a picture, next to the date and the place. Switch on **Weather** under **Label on the photo**, in a [schedule](/guide/schedules#label-on-the-photo) or when you send a picture to a Canvas, and choose what it shows:

- **Sky icon**: an icon for the sky at that moment (sun or moon, clouds, fog, drizzle, rain, snow, thunderstorm), before the temperatures. It is drawn in the label's text colour, like the icons of the Hub.
- **Low and high**: the day's lowest and highest temperature.
- **Chance of rain**: the day's highest chance of rain.
- **Weather in (hours)**: 0 for the moment the picture changes, or up to 47 hours later. Low, high and rain are those of the day of that moment, so this picks the day: a Canvas that changes at 22:00 with 10 hours shows tomorrow, and the label starts with "Tomorrow:" (or the weekday after that).

The weather is for the Canvas's location, or the hub's when the Canvas has none. Under the options the Hub shows how the weather part would read right now; when sending, **Preview** shows the whole picture with its label. A picture keeps the weather of when it was made: a schedule that changes once a day shows that morning's forecast all day. If there is no location or the weather source does not answer, the picture goes out without the weather.

## In AI prompts

The prompt of an [AI collection](/guide/ai-images#placeholders) can use the weather too: `{condition}`, `{temperature}`, `{daypart}`, `{sunrise}` and `{sunset}` are filled in when each picture is made, for the location of the Canvas showing it, at the moment the picture is made for (now, or a number of hours ahead). `{place}` names that location.

## As a weather report

A **weather report** is a collection that shows a picture of the forecast: the sky and the temperature now in big flat colour (yellow for sun, blue for rain, dark for night, white for cloud), the next hours, the next three days, and sunrise and sunset. Choose **Weather report** as the photo source in **New collection**, then show the collection on a Canvas in its [schedule](/guide/schedules). A new report is drawn shortly before the Canvas changes, in the Canvas's own panel size, so it never holds up the change. The newest four are kept. **Sync** makes one right away.

The settings are the same in the new-collection card, in **Settings** of the collection and, as the starting point of every new report, in **Settings > Photo sources > Weather report**. The picture beside them shows the effect at once. A report you already made keeps its own settings when you change the starting point.

- **What is shown**: the high, low, chance of rain and wind; the next hours (6 of them, 1, 2, 3 or 6 hours apart); 0 to 3 days after today; sunrise and sunset. With nothing in the white part, the big part fills the picture.
- **Colour**: by the weather, or one fixed colour (yellow, blue, green, red or black).
- **Temperature** in °C or °F.
- **Location**: by default the location of the first Canvas showing the collection, else the hub's (Settings > Location). To show the weather of one place on Canvases elsewhere, or to make a report per place, choose a place of its own.

The forecast comes from the [weather source](#where-it-comes-from) of the hub.

Want another source? See [Adding a weather provider](/development/weather-providers).
