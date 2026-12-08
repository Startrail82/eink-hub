# Virtual frame

A **Virtual frame** shows a Canvas in a web browser. An old tablet, a kiosk screen or a TV becomes a frame. It is also the quickest way to try the hub without hardware: schedules, collections and photos sent by hand work as they do on a real frame.

## Adding it and pairing a screen

1. **Add Canvas → Add manually → Virtual frame**, with a name if you like. The hub opens its **Connection** tab.
2. Open the **kiosk link** (`…/v/<token>`) in the browser of the screen that will show the Canvas, **within the hour**.
3. The first browser to open it is **paired**: from then on it is the frame's screen, and the link shows nothing anywhere else.

The paired browser keeps a key of its own, in a cookie and in the page's local storage. The hub stores only a hash of it. Another browser with the same link only gets a page saying it isn't paired, without the Canvas's name or pictures.

In the **Connection** tab:

- **Pair a screen** (or **Pair another screen**) opens pairing for another hour. The screen that pairs next replaces the one before, which stops being served. Until then, the old screen keeps working.
- **Unpair** forgets the paired screen. Its page goes blank, showing a note.

The pairing is done by the page's script, not by opening the link. That way the link previews that chat apps and mail scanners load don't pair themselves before your screen does.

A Virtual frame has one screen. For two screens showing the same thing, add two Virtual frames with the same schedule.

The links use the hub's [local URL](/guide/addresses). To pair a screen outside your network, use the same path on the hub's external address. The pairing belongs to that address: a browser paired at the local address isn't paired at the external one.

::: tip If a screen loses its pairing
Private browsing, "clear data on exit" and some TV browsers forget cookies and local storage. Such a screen shows the "not paired" note after a restart: press **Pair a screen** and reload the page on it.
:::

## The kiosk page

- It shows the picture full screen on a black background, with no controls. **Double tap** (or double click) for full screen, where the browser allows it. Kiosk apps and "Add to home screen" usually start full screen anyway.
- The page **keeps the screen on** while it is visible, in browsers that support it ([Screen Wake Lock](https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API)). Elsewhere, turn the screen timeout off in the device's settings.
- It checks with the hub every 30 seconds at most, so a photo sent by hand shows up within that time. Outside a schedule's active hours it waits until the next change.
- The new picture is loaded first and then swapped in, so the screen never goes blank. If the hub can't be reached, the last picture stays on screen and the page keeps trying.
- It is plain HTML and old-style JavaScript, so it also runs in old tablet and TV browsers.

## Size and colours

In the **Connection** tab:

- **Size → From the browser window** (the default). Pictures are drawn at the size of the window showing them, in device pixels. Turning a tablet sideways turns the Canvas too, and the picture on screen is drawn again for the new shape.
- **Size → Set by hand**. Pictures are drawn at the width and height you give, and fitted to the window. This is useful for the image link, or for previewing a real frame's resolution.
- **Colours → Full colour** sends a JPEG. A palette (**Spectra 6**, **ACeP 7**, **4 greys**, **black & white**) sends a PNG dithered the way the hub dithers for e-ink panels, to preview how a photo would look on one.

## The image link

Some clients show an image from a URL but can't be paired: Home Assistant, a smart display, a digital signage player. For them, switch on **Image link**. The Virtual frame then gets a second link, `…/v/img/<token>`, with a token of its own, that answers with the picture on the Canvas now (JPEG, or PNG with a palette).

- It is **off by default**. Unlike the kiosk link, **anyone with it sees the pictures**, so give it only to the client that needs it.
- **New image link** replaces its token: whatever used the old one stops updating. Switching it off removes it.
- It moves the Canvas on exactly as the kiosk page does: queued photos, then the welcome picture, then due rotations.
- It sends an `ETag`, so a client that asks again with `If-None-Match` gets `304 Not Modified` while the picture hasn't changed.
- Add `.jpg` or `.png` to the link if a client needs an extension, and `?w=<width>&h=<height>` (in pixels) to set the size when it comes from the browser window.

For example, in Home Assistant a **Generic Camera** with the image link as its *still image URL* shows the Canvas on a dashboard.

## Privacy

- The kiosk link alone shows nothing once a screen is paired. Its token can't be guessed: 144 random bits.
- The pages and pictures are marked `noindex` and are never cached by the browser as part of the app.
- Tokens are hidden in the hub's logs (`/v/<token>/…`), so the log viewer and exported logs don't give them away.

## Coming from a Test Canvas

Earlier versions had a **Test Canvas**: a BLOOMIN8 simulated inside the hub. On upgrade, every Test Canvas becomes a Virtual frame and keeps its name, schedules and history. Press **Pair a screen** to show one in a browser. To develop against a simulated BLOOMIN8, use `npm run fake-frame` (see [Development](/development/)).
