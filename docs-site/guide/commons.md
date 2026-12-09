# Wikimedia Commons picture of the day

A **Commons picture of the day** collection fills itself with the [picture of the day](https://commons.wikimedia.org/wiki/Commons:Picture_of_the_day) of Wikimedia Commons: every day a photo chosen by the Commons community (landscapes, animals, buildings, old maps…), with its description, its author and its licence. The Hub can draw these on the picture as a card.

## 1. Make the collection

Open **Collections**, press **New collection** and pick **Wikimedia Commons**. Nothing has to be set up first: no account and no key.

| Setting | What it does |
| --- | --- |
| **Which pictures** | **Today's**: every day the newest picture of the day is added. **Random days**: every day the picture of a random day of the archive (since 2016) is added. |
| **On video days, a random one from the archive** | With **Today's** only. Off: a video day keeps the last picture. On: the picture of a random day of the archive is added in its place, once for that day. |
| **Pictures to keep** | How many pictures the collection keeps (7 by default); `0` keeps them all. The oldest are deleted from the Hub unless another collection has them; the one a Canvas is showing stays until it changes. |

The first picture arrives as soon as the collection is made. Then the Hub asks Commons again right before a Canvas changes: once a day, and for today's picture also when the day changes in UTC, which is when Commons changes its picture. **Sync** asks at once.

A few days are a video or a sound instead of a picture. Those days are skipped: the last picture stays, or a random day of the archive comes in its place when that option is on (with **Random days**, another day is picked). Drawings (SVG) are added as the PNG copy Commons makes of them.

Each picture is downloaded at 1920 pixels wide at most, from the copies Commons makes: enough for any Canvas, and a few MB at most (some originals are hundreds of MB).

A Canvas always shows the newest picture it has not shown yet, so the schedule has no **Order** for this collection. Once it has shown them all, it picks one of the kept pictures at random. **Only pictures that suit the Canvas** works as for any other collection.

## 2. Show the description, the author and the licence

Turn on **Title and text** (under the label options) when you send a picture to a Canvas, or in the [schedule](/guide/schedules) you create for this collection. The Canvas then shows the picture with a card in the bottom-left corner:

- **Title**: the name of the file on Commons, without its extension.
- **Text**: the description of the picture, in the Hub's language (**Settings > Language**) when Commons has it. When it doesn't, its short caption in that language, else the English description.
- **Credit**: the author and the licence, for example *Jane Doe · CC BY-SA 4.0*.

Pictures keep the description in the language the Hub had when they were added.

## Credits and licences

The pictures are by their authors and are published under free licences, such as Creative Commons Attribution-ShareAlike or public domain. Most of these licences ask to name the author and the licence wherever the picture is shown: keep **Title and text** on if the Canvas is in a place others see. Each picture's page on Commons has the full details.

The pictures come from the [Wikimedia feed API](https://api.wikimedia.org/wiki/Feed_API/Reference/Featured_content), the same one that gives Wikipedia's featured content of the day.
