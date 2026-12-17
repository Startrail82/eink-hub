# Weather

The hub gets the weather from one service, chosen for the whole hub. It uses it in three places:

- The [label on the photo](/guide/labels#weather-in-the-label): the low, high and chance of rain at the Canvas.
- [AI prompts](/guide/ai-images#placeholders): the weather placeholders.
- The [weather report](#weather-report): a picture of the forecast, made as a collection.

The weather is always the one at the Canvas's [location](/guide/locations), or the hub's when the Canvas has none.

## Weather source

Choose the service under **Settings > Photo sources > Weather**. The row is there even if you never make a weather report, since labels and prompts use it too.

| Source | Account | Notes |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) (default) | None | Free, no key. [Weather data by Open-Meteo.com](https://open-meteo.com/), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [OpenWeatherMap](https://openweathermap.org/api/one-call-4) | API key with the **One Call API** subscription | 1,000 calls a day free, pay per call above that. The hub uses [One Call 4.0](https://openweathermap.org/api/one-call-4), or [3.0](https://openweathermap.org/api/one-call-3) when the key is refused there: at most about 480 calls a day for one place. Set a daily limit in your OpenWeatherMap account so it never charges. |

A key is saved on the hub, never sent back to the browser, and forgotten when you choose another source. **Test connection** tries the source with the key you typed before you save it, and below the choice the hub shows the weather it gets for your hub location right now. If nothing shows, check that a [location](/guide/locations#hub-location) is set.

The hub knows the weather now, hour by hour for the next two days, and per day (low and high, chance of rain, sunrise and sunset), and keeps each forecast 15 minutes per place.

The **units** in the same row, °C with km/h or °F with mph, are those of the weather reports.

Want another weather source? See [Adding a weather provider](/development/weather-providers).

## Weather report

A **weather report** is a collection that shows a picture of the forecast: the sky and the temperature now in big flat colour (yellow for sun, blue for rain, dark for night, white for cloud), the next hours, the next three days, and sunrise and sunset.

### Make one

In **Collections**, press **New collection** and choose **Weather report**. Give it a name, choose what it shows (the picture beside the settings shows the effect at once) and press **Create**. Then show the collection on a Canvas in its [schedule](/guide/schedules).

![A new collection: pick the weather report source, name it and watch the preview follow the settings](/screenshots/new-collection.gif)

A report is drawn shortly before the Canvas changes, in the Canvas's own panel size, upright or on its side as chosen under the preview, so it never holds up the change. **Sync** makes one right away. Each one is a new picture: the collection keeps the newest few (4 unless you choose otherwise) and the one on a Canvas stays until it is replaced. When the Canvas showing a report changes size (a Virtual Canvas's browser going full screen, a size set by hand), the report is made again for the new size.

### Its settings

- **What is shown**: the high, low, chance of rain and wind; the next hours (6 of them, 1, 2, 3 or 6 hours apart); 0 to 3 days after today; sunrise and sunset. With nothing in the white part, the big part fills the picture.
- **Colour**: by the weather, or a background and text colour of your own, chosen with the same picker as the date label. With only a background, the text is black or white, whichever reads best.
- **Pictures to keep**: how many pictures the collection keeps; `0` keeps them all. The oldest are deleted from the hub unless another collection has them.
- **Location**: by default the location of the first Canvas showing the collection, else the hub's. To show the weather of one place on Canvases elsewhere, or to make a report per place, choose a place of its own.

Change them later with **Settings** in the collection.
