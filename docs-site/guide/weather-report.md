# Weather report

A **weather report** is a collection that shows a picture of the forecast: the sky and the temperature now in big flat colour (yellow for sun, blue for rain, dark for night, white for cloud), the next hours, the next three days, and sunrise and sunset. It needs a [location](/guide/locations) and a [weather source](/guide/locations#weather), both for the whole hub.

## Make one

In **Collections**, press **New collection** and choose **Weather report**. Give it a name, choose what it shows (the picture beside the settings shows the effect at once) and press **Create**. Then show the collection on a Canvas in its [schedule](/guide/schedules).

![A new collection: pick the weather report source, name it and watch the preview follow the settings](/screenshots/new-collection.gif)

A report is drawn shortly before the Canvas changes, in the Canvas's own panel size, upright or on its side as chosen under the preview, so it never holds up the change. **Sync** makes one right away. Each one is a new picture: the collection keeps the newest few (4 unless you choose otherwise) and the one on a Canvas stays until it is replaced. When the Canvas showing a report changes size (a Virtual Canvas's browser going full screen, a size set by hand), the report is made again for the new size.

## Settings

- **What is shown**: the high, low, chance of rain and wind; the next hours (6 of them, 1, 2, 3 or 6 hours apart); 0 to 3 days after today; sunrise and sunset. With nothing in the white part, the big part fills the picture.
- **Colour**: by the weather, or a background and text colour of your own, chosen with the same picker as the date label. With only a background, the text is black or white, whichever reads best.
- **Pictures to keep**: how many pictures the collection keeps; `0` keeps them all. The oldest are deleted from the hub unless another collection has them.
- **Location**: by default the location of the first Canvas showing the collection, else the hub's. To show the weather of one place on Canvases elsewhere, or to make a report per place, choose a place of its own.

Change them later with **Settings** in the collection.

The **units** are the hub's, for every report: °C with km/h or °F with mph, under **Settings > Photo sources > Weather report**.

Want another weather source? See [Adding a weather provider](/development/weather-providers).
