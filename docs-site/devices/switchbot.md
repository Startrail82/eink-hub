# SwitchBot AI Art Frame <Badge type="warning" text="not tested" />

::: warning Not tested on real hardware
This integration follows the published protocol and is covered by automated tests, but hasn't been tried on a real device yet. Reports are welcome in the [issues](https://github.com/yayitazale/eink-hub/issues).
:::

The [SwitchBot AI Art Frame](https://www.switch-bot.com/products/switchbot-ai-art-frame) (7.3″, 13.3″ and 31.5″, E Ink Spectra 6) and the **AI Art Frame 2** work through SwitchBot's official cloud API ([OpenAPI v1.1](https://github.com/OpenWonderLabs/SwitchBotAPI/blob/main/devices/others/ai-art-frame-2.md)), the same one Home Assistant's SwitchBot Cloud integration uses. SwitchBot doesn't publish a LAN API for these frames, so the hub can't talk to them directly.

## How it works

```
hub ──uploadImage (JPEG as base64)──▶ SwitchBot cloud ──(next check-in)──▶ frame
```

1. The hub renders the photo at the panel's size (JPEG).
2. It uploads the picture itself to SwitchBot's cloud with the `uploadImage` command. Nothing on the hub has to be reachable from the internet.
3. The cloud keeps it and passes it to the frame the next time the frame checks in.
4. Every 30 minutes the hub reads the frame's status (battery, online, current picture). When the picture the frame shows changes after a send, the delivery is marked as confirmed.

The hub can't wake the frame or make it check in sooner. Each call counts against your account's limit of 10,000 a day, which is far more than the hub uses.

## Adding it

1. In the SwitchBot app: **Profile → Preferences → About**, tap **App version** 10 times, then **Developer options** shows your **token** and **secret**.
2. In the hub: **Add Canvas → Add manually → SwitchBot**, paste both and press **Find my frames**.
3. Pick the frame and its size, and add it.

The token and secret are stored on the hub only and never sent back to the browser. You can replace them under **Connection**.

Set the frame to show a **single picture** (not a slideshow) in the SwitchBot app. In slideshow mode the frame also rotates through its album on its own, mixing in pictures the hub didn't choose.

## Full album

Every picture the hub sends is added to the frame's album. When SwitchBot answers that the album is full, the hub deletes the **oldest** picture (never the one on screen) and tries again. If there is still no room, the send fails with a message in **Settings → Server logs**; delete some pictures in the SwitchBot app.

## Limitations

- No local control. Without internet the frame keeps its last picture.
- Only **Next** is available as an action; no sleep, reboot or on-device galleries.
- SwitchBot doesn't document the accepted image formats, sizes or how many pictures fit in the album. The hub sends JPEGs at the panel's native size.
- If someone changes the picture on the frame itself before the hub's picture arrives, the hub may mark the send as confirmed too early.
