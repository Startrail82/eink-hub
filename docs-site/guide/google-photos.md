# Google Photos

A **Google Photos** collection follows an album you share by link. The Hub downloads the album's photos and keeps the collection in step with it: photos you add to the album come in, and photos you take out of it leave.

## 1. Share the album

1. In Google Photos (the app or [photos.google.com](https://photos.google.com)), open the album, or make one with the photos you want on your Canvases.
2. Tap **Share** and create a link. Anyone with the link can see the album, so share only what you are happy to show that way.
3. Copy the link. It looks like `https://photos.app.goo.gl/…` (the longer `https://photos.google.com/share/…` works too).

Keep the album shared: if you stop sharing it, the Hub can no longer see it.

## 2. Make the collection

Open **Collections**, press **New collection** and pick **Google Photos**. Nothing else has to be set up: no Google account in the Hub, and no key.

| Setting | What it does |
| --- | --- |
| **Shared album link** | The album's link. |
| **Orientation** | **Both** takes every photo. **Landscape** or **Portrait** takes only the album's wide or upright photos; square photos are left out with either. Changing it takes out the photos that no longer fit. |

The Hub downloads the album's photos as soon as the collection is made, a few at a time, and they show in the collection as they arrive. A large album takes a while; **Sync** shows as busy until it is done. Then the Hub looks at the album again every 6 hours, and at once when you press **Sync**:

- photos added to the album are downloaded;
- photos taken out of the album leave the collection, and the Hub too unless another collection has them. The one a Canvas is showing stays until it changes.

Photos keep the date Google shows for them, and the place they were taken when the photo has it, so the date and place labels work as for any photo. Videos in the album are left out. Photos in a format the Hub cannot read (HEIC) are downloaded as a JPEG copy of up to 3840 pixels, which keeps the date but not the place.

Albums of any size work. The album's page has the first 300 photos, and the Hub asks Google for the rest 300 at a time, as the page does when you scroll it (up to 15,000 photos).

Deleting the collection deletes its photos from the Hub too, unless another collection has them, even while the first sync is still running.

To follow another album, open the collection, press **Settings** and paste the other link: the photos of the old album leave, and the new album's come in.

## Why a shared album, and what can go wrong

Google Photos has no way for a self-hosted app to read your library any more. Since March 2025 the Google Photos Library API only returns photos the app uploaded itself. The Picker API only lets you pick photos by hand, each time, so it cannot fill a collection by itself.

A shared album is a public web page, and the Hub reads that page and asks for the rest of the photos the way the page does. Neither is an API Google documents, and Google can change them without notice. If it does, syncing stops with *The shared album page has no photos* until the Hub is updated, and the photos already downloaded stay. The same message shows when the link is not public or the album is empty.

If you would rather not share an album by link, export the photos with [Google Takeout](https://takeout.google.com) and add them as [uploads](/guide/uploads).
