# Weather report

A **weather report** is a collection that shows a picture of the forecast: the sky and the temperature now in big flat colour (yellow for sun, blue for rain, dark for night, white for cloud), the next hours, the next three days, and sunrise and sunset. It needs a [location](/guide/locations) and a [weather source](/guide/locations#weather), both for the whole hub.

## Make one

In **Collections**, press **New collection** and choose **Weather report**. Give it a name, choose what it shows (the picture beside the settings shows the effect at once) and press **Create**. Then show the collection on a Canvas in its [schedule](/guide/schedules).

A report is drawn shortly before the Canvas changes, in the Canvas's own panel size, so it never holds up the change. The newest four pictures are kept. **Sync** makes one right away.

## Settings

- **What is shown**: the high, low, chance of rain and wind; the next hours (6 of them, 1, 2, 3 or 6 hours apart); 0 to 3 days after today; sunrise and sunset. With nothing in the white part, the big part fills the picture.
- **Colour**: by the weather, or one fixed colour (yellow, blue, green, red or black).
- **Temperature** in °C or °F.
- **Location**: by default the location of the first Canvas showing the collection, else the hub's. To show the weather of one place on Canvases elsewhere, or to make a report per place, choose a place of its own.

Change them later with **Settings** in the collection. Under **Settings > Photo sources > Weather report** an admin sets what every *new* report starts with; a report you already made keeps its own settings.

Want another weather source? See [Adding a weather provider](/development/weather-providers).
