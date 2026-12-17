# Adding a Canvas

A **Canvas** is a frame the hub drives. Add one under **Canvas → Add Canvas**.

![Adding a Canvas: Add Canvas, Add Canvas manually, a kind of frame, a name](/screenshots/add-canvas.gif)

## Kinds of frame

- **Search the network** finds BLOOMIN8 frames (wake them first by pressing the button on the back). See [BLOOMIN8](/devices/bloomin8).
- **Add manually**, choosing the kind of frame:
  - **BLOOMIN8**: by IP address. See [BLOOMIN8](/devices/bloomin8).
  - **SwitchBot**: with your SwitchBot token and secret. See [SwitchBot](/devices/switchbot).
  - **TRMNL**: by MAC address. See [TRMNL firmware](/devices/trmnl).
  - **DIY frame**: you get an endpoint and a token for your firmware. See [Build your own](/diy/).
  - **Virtual frame**: shows the Canvas in a browser (an old tablet, a kiosk screen, a TV), and lets you try the hub without hardware. See [Virtual frame](/devices/virtual).

How each kind compares (connection, how it wakes, battery) is in [Supported devices](/devices/).

## Name

To rename a Canvas, an admin opens it and clicks its name, or changes it in its **Settings**.

## Orientation

You choose how the frame hangs, **portrait** or **landscape** (a DIY frame takes it from the width and height you give it, a Virtual frame from the window showing it). You can change it later in the frame's **Settings**.

## Welcome picture

The first time a frame connects it shows a welcome picture with a QR code that opens the hub, laid out for the way the frame hangs. If you change the orientation while the welcome picture is on screen, the hub sends it again the right way round. The QR code opens the hub's [external URL](/guide/addresses#external-url-external-url), or its local one.

## Order

To change the order the Canvases are listed in, an admin opens **Canvas → Reorder** (shown once there are two or more). Drag a Canvas to its place, with the mouse anywhere on the card or with a finger from the grip at its top left, or use the arrows to move it one place. Every change saves at once; **Done** leaves the mode. The order is the same for everyone and everywhere the hub lists Canvases (Schedule, Send to, Logs). New Canvases go last.
