# Locations & weather

The location is used for the [weather](#weather), for the `{place}` of [AI prompts](/guide/ai-images#placeholders), and to leave out the home country in [photo labels](/guide/schedules#label-on-the-photo).

## Hub location

Under **Settings → Location**, search for your town or city, enter coordinates, or press **Use my location** (only offered when the hub is opened over https). The search runs on the hub, in a built-in list of places with at least 1000 people ([GeoNames](https://www.geonames.org), CC BY 4.0): nothing is sent to an outside service. The country of that place is the home country that photo labels can leave out.

Hubs that only had a home country keep it until you pick a location.

## Canvas location

A Canvas that hangs somewhere else, for example a frame at work in another town, can have its own location, under the Canvas's **Settings → Location**. Features that need a place take the Canvas's location when it has one, otherwise the hub's.

## Weather

The hub fetches the weather for the Canvas's location (or the hub's) and uses it in the [label on the photo](/guide/schedules#weather-in-the-label) and in [AI prompts](/guide/ai-images#placeholders). It knows the weather now, hour by hour for the next two days, and per day (low and high, chance of rain, sunrise and sunset), and keeps each forecast 15 minutes per place.

Choose the service for the whole hub under **Settings > Photo sources > Weather report** (it is there even if you never make a weather report; labels and prompts use it too):

| Source | Account | Notes |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) (default) | None | Free, no key. [Weather data by Open-Meteo.com](https://open-meteo.com/), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| [OpenWeatherMap](https://openweathermap.org/api/one-call-4) | API key with the **One Call API** subscription | 1,000 calls a day free, pay per call above that. The hub uses [One Call 4.0](https://openweathermap.org/api/one-call-4), or [3.0](https://openweathermap.org/api/one-call-3) when the key is refused there: at most about 480 calls a day for one place. Set a daily limit in your OpenWeatherMap account so it never charges. |

A key is saved on the hub, never sent back to the browser, and forgotten when you choose another source. **Test connection** tries the source with the key you typed before you save it, and below the choice the hub shows the weather it gets for your hub location right now. If nothing shows, check that a [location](#hub-location) is set.

Want another weather source? See [Adding a weather provider](/development/weather-providers).
