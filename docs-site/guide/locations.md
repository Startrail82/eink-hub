# Location

The location says where the hub is, and each Canvas that hangs elsewhere can have its own. These use it:

- **[Label on the photo](/guide/schedules#label-on-the-photo)**: the home country is left out of the place, and the [weather in the label](/guide/schedules#weather-in-the-label) is the one at the Canvas.
- **[AI images](/guide/ai-images#placeholders)**: `{place}` and the weather placeholders in a prompt.
- **[Weather report](/guide/weather-report)**: the forecast it draws is the one for that place.

The weather for all of them comes from the [weather source](/guide/weather-report#weather-source) chosen for the whole hub.

## Hub location

Under **Settings → Location**, search for your town or city, enter coordinates, or press **Use my location** (only offered when the hub is opened over https). The search runs on the hub, in a built-in list of places with at least 1000 people ([GeoNames](https://www.geonames.org), CC BY 4.0): nothing is sent to an outside service. The country of that place is the home country that photo labels can leave out.

Hubs that only had a home country keep it until you pick a location.

## Canvas location

A Canvas that hangs somewhere else, for example a frame at work in another town, can have its own location, under the Canvas's **Settings → Location**. Features that need a place take the Canvas's location when it has one, otherwise the hub's.
