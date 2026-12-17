# Unsplash

An **Unsplash** collection fills itself with free photos from [Unsplash](https://unsplash.com): a topic (nature, wallpapers, travel…), one of Unsplash's collections, or a search. Every day a new batch of random photos arrives, each with its description, where it was taken and its photographer. The Hub can draw these on the picture as a card.

## 1. Get an Access Key

Unsplash asks every app to use a key of its own:

1. Sign in at [unsplash.com/developers](https://unsplash.com/developers) and press **New Application**.
2. Accept the terms and give it a name (for example *eink-hub at home*).
3. Copy the **Access Key** of the new app. The Hub doesn't need the Secret Key.

In the Hub, open **Settings > Photo sources > Unsplash**, paste the key and press **Save**. **Test connection** checks it with Unsplash. **Remove key** forgets it, and Unsplash collections stop getting new photos until a key is saved again.

A new app is a *demo* app, which allows 50 requests an hour. A batch costs one request, plus one per new photo to count its download (see [Credits](#credits)), plus one the first time to look up the topic or collection. A batch of 10 is about 12 requests, which is nothing for one batch a day. Pressing **Sync** several times in an hour, though, uses the 50 up after about four syncs: the collection then says the key is out of requests, and it works again the next hour. Ask Unsplash to review the app (*production*, 5000 requests an hour) only if you run a lot of Unsplash collections.

## 2. Make the collection

Open **Collections**, press **New collection** and pick **Unsplash**. Until a key is saved it shows as **Not set up**.

| Setting | What it does |
| --- | --- |
| **Photos from** | **Topic**: one of Unsplash's [topics](https://unsplash.com/t), such as `nature`, `wallpapers` or `travel`. **Collection**: one of Unsplash's [collections](https://unsplash.com/collections), by its id. **Search**: photos found by some words. |
| **Topic** / **Collection** / **Search words** | What to take the photos from. You can paste the address of a topic (`https://unsplash.com/t/nature`) or a collection (`https://unsplash.com/collections/1580860/ocean`): an address says itself which one it is, and **Photos from** follows it. Search words may be left empty to take any photo. |
| **Orientation** | **Both** (the default) takes photos of any orientation. **Landscape** or **Portrait** ask only for that one. |
| **Photos each day** | How many random photos each batch brings (10 by default, 30 at most). A batch is a single request to Unsplash, whatever its size. |
| **Pictures to keep** | How many photos the collection keeps (30 by default); `0` keeps them all. The oldest are deleted from the Hub unless another collection has them; the one a Canvas is showing stays until it changes. |

Illustration topics (`https://unsplash.com/t/illustration-…`) work too. Unsplash's random request leaves illustrations out, so for a topic that has only illustrations the Hub lists the topic from a random page instead, which costs one more request. A topic or a collection Unsplash doesn't have says so, instead of filling with random photos, and so does a topic or a search with no pictures in the chosen orientation.

The first batch arrives as soon as the collection is made. Then the Hub asks for a new batch once a day, right before a Canvas changes. **Sync** asks at once. Photos the collection already has are not added again.

Each photo is downloaded no larger than the biggest Canvas that shows the collection (1600 pixels when none does yet), as a JPEG made by Unsplash.

The schedule's **Order** applies as for any other collection, and so does **Only pictures that suit the Canvas**.

If a batch fails (a wrong key, or no requests left this hour), the collection shows the error and the Hub waits an hour before trying again on its own. **Sync** tries again at once. Failures are also listed in **Settings > Logs**.

## 3. Show the description and the photographer

Turn on **Title and text** (under the label options) when you send a picture to a Canvas, or in the [schedule](/guide/schedules) you create for this collection. The Canvas then shows the photo with a card in the bottom-left corner:

- **Title**: the photo's description, else the one Unsplash writes for the blind.
- **Text**: where it was taken, when the photographer said so.
- **Credit**: *Photo by Jane Doe (@janedoe) on Unsplash*, in the Hub's language (**Settings > Language**).

Photos keep the language the Hub had when they were added.

The **date** label shows nothing on these photos: Unsplash gives no date of taking, and the copy the Hub downloads has no EXIF.

## Credits

The photos are by their photographers and are free to use under the [Unsplash License](https://unsplash.com/license). The [API guidelines](https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines) ask apps to:

- **Credit the photographer and Unsplash.** The Hub keeps the credit with each photo. Keep **Title and text** on if the Canvas is in a place others see.
- **Count each download.** The Hub tells Unsplash each time it adds a photo to a collection, which counts towards the photographer's statistics.
