# Adding a weather provider

The Hub gets its [weather](/guide/weather-report#weather-source) through a small interface, so another service can be added without touching the rest of the code. [Open-Meteo](https://open-meteo.com/) is the first provider and the default; [OpenWeatherMap](https://openweathermap.org/api/one-call-4) (One Call 4.0, falling back to 3.0, with a key) is the second. The source is chosen under **Settings > Photo sources > Weather report**.

## What a provider does

A provider is an object with four fields, defined in `apps/server/src/lib/weather/provider.ts`:

| Field | Meaning |
| --- | --- |
| `id` | Stable name that is saved in the settings, for example `open-meteo`. |
| `name` | Name shown in Settings. |
| `key` | `'none'`, `'optional'` or `'required'`: whether Settings shows a field for an API key. |
| `fetch({ latitude, longitude, apiKey })` | Returns a `WeatherForecast`, or throws a `WeatherError` with a readable message. |

A `WeatherForecast` is the same for every provider. Temperatures are degrees Celsius, wind is km/h, and times are local at the place (`YYYY-MM-DDTHH:MM`, no time zone suffix):

| Part | Meaning |
| --- | --- |
| `current` | Conditions right now: `time`, `code`, `temperature`, `wind` (or `null`), `isDay`. |
| `hourly` | One entry per full hour from the current hour onward, for at least 48 hours: `time`, `code`, `temperature`, `wind`, `isDay` and `rain` (chance of rain in percent, or `null`). |
| `daily` | One entry per day from today onward, for at least three days: `date` (`YYYY-MM-DD`), `code` (the sky of the day, or `null`), `high`, `low`, `rain`, `sunrise`, `sunset` (each may be `null`). |

`code` is a WMO weather code (`0` clear, `3` overcast, `63` rain, `95` thunderstorm...). Convert the service's own codes to WMO.

Everything that uses the weather asks for a `WeatherSnapshot`: the forecast at one moment (now, or a number of hours ahead) together with the figures of that day. The Hub builds it from your forecast with `snapshotAt`, so a provider never has to know about hours ahead, labels or prompts.

## Write it

1. Add `apps/server/src/lib/weather/<name>.ts` that exports a `WeatherProvider`. `openmeteo.ts` is a complete example, including the function that turns the service's answer into a forecast. `openweathermap.ts` shows a service that needs a key, answers in several calls (with pages), gives times as Unix timestamps with a time zone offset, and has its own condition codes to convert to WMO.
2. Add the provider to the `weatherProviders` list in `apps/server/src/lib/weather/index.ts`. Settings lists it from there, and shows the key field when `key` is not `'none'`.

Keep the provider's key out of logs and error messages. The key is saved on the Hub, never sent back to the browser, and forgotten when another provider is chosen.

## Develop and test

Set up the Hub as in [Run it locally](/development/#run-it-locally).

**Automated tests.** Add tests that turn a saved sample answer of the service into a forecast, and check the times, the temperatures and the WMO codes you converted (see `apps/server/test/weather.test.ts`, and `weather-owm.test.ts` for a service with a key). Stub `fetch`: the tests must not call the real service. Run them with:

```bash
npm test -w apps/server -- weather
```

**Against the real service.** Start the Hub with `npm run dev:server` and `npm run dev:web` and open `http://localhost:5173`, then:

1. Set a place under **Settings > Location**.
2. Under **Settings > Photo sources > Weather report**, choose your provider, enter a key if it needs one, and press **Test connection**. It should name your service and give the temperature now.
3. Save, and check the weather the Hub shows below the choice.
4. Send a picture to a Canvas (a Virtual frame is enough) with **Weather** on under **Label on the photo**, and use **Preview** with a few values of **Weather in (hours)**, including the next day and up to 47 hours ahead. The sky, low, high and chance of rain should match what the service itself says.

Try a place in another time zone too, since times must be local at the place.

## Send it

Open a pull request as described in [Send a pull request](/development/#send-a-pull-request), with a `feat(weather): …` commit. In the description, link the service's API documentation, say whether it needs a key and what it costs, and confirm you tried it against the real service.
