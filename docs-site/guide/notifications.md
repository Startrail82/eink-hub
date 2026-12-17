# Low-battery notifications

A battery Canvas that runs flat just stops updating, and nobody notices for days. The hub watches every Canvas's battery level and warns you in three ways: in the app, as a push notification on your phone or computer, and through a webhook you can point at ntfy, Home Assistant, Gotify or anything similar.

Everything is in **Settings → General → Notifications**. Changing the alert settings and the webhook is for admins; turning push on for your own device is for everyone.

## When an alert fires

- **Threshold.** An alert fires when a Canvas reports a battery level at or below the threshold. The default is 20 %; you can set anything from 5 to 50 %. The feature is on by default.
- **Once per crossing.** The hub alerts the first time a level is at or below the threshold and then stays quiet, however often the Canvas reports the same low level (a Canvas that pulls every 15 minutes does not repeat itself).
- **Re-arm at +5 %.** Once the level climbs back to the threshold plus 5 % (25 % with the default), the Canvas is armed again and the next drop alerts again. Charging from 18 % to 22 % and falling back does not alert twice. There is no "recovered" message.
- **Frames without a battery are ignored**: a virtual Canvas or a device that reports no level never alerts.
- **Independent of statistics.** Alerts work whether or not battery statistics are on.
- Changing the threshold does not fire anything by itself: the next battery report decides.

It works for every kind of Canvas that reports a level: BLOOMIN8 (push and schedule pull), TRMNL (`Battery-Voltage`) and Open Frame.

## In the app

- Below the threshold, the battery indicator turns **red** in the overview and in the Canvas detail. This shows even if alerts are turned off. The "Battery low (N %)" text in the Canvas detail and the pop-up on entering the hub need alerts turned on.
- When you open the hub, a **popup** lists the Canvases that are low. Dismissing it hides it until a Canvas crosses the threshold again.

## Push notifications

Push reaches a device even when the hub is not open. It is per device: each browser or phone that should be warned turns it on for itself with **Turn on** in Settings → General → Notifications.

- **HTTPS is required.** Browsers only offer push on a secure origin: `https://…` or `localhost`. On a plain `http://192.168.x.x` address the option is not available, and the card says so. Use the hub behind HTTPS ([a reverse proxy or Tailscale HTTPS](/guide/access#from-anywhere-privately)) or use the webhook below.
- **Android and desktop** (Chrome, Edge, Firefox): open the hub over HTTPS, press **Turn on** in Settings → General → Notifications and accept the browser prompt.
- **iPhone and iPad** need iOS or iPadOS **16.4 or later**, and the hub added to the Home Screen first (Safari → Share → **Add to Home Screen**). Open it from that icon, then enable notifications there. Safari tabs cannot receive push.
- Push goes through the browser maker's service (Google, Apple or Mozilla), so the hub needs outbound internet access. The content is encrypted end to end.
- Tapping a notification opens that Canvas in the hub. **Firefox on Android** opens it in a normal Firefox tab, not in the installed app, when the app is not already open: a Firefox limitation ([bug 1825910](https://bugzilla.mozilla.org/show_bug.cgi?id=1825910)). Chrome opens the installed app.
- To turn it off, press **Turn off** there. A device that stops answering (for example, the app was uninstalled) is dropped automatically.

## Webhook

Set a **webhook URL** (`http://` or `https://`) and the hub sends a `POST` with a JSON body for every alert. It works on plain HTTP, so it is the way to get alerts on a hub without HTTPS.

Body:

```json
{
  "event": "battery_low",
  "title": "Battery low: Living room",
  "message": "Living room is at 15 %. It will stop updating when it runs out.",
  "frame": { "id": 3, "name": "Living room" },
  "level": 15,
  "threshold": 20,
  "url": "https://hub.example.com/frames/3"
}
```

`event` is `battery_low`, or `test` for the test button (then `frame` and `level` are `null`). `title` and `message` are written in the hub's language; the exact wording above is only an example. `url` is the Canvas page, absolute when you have set an external URL.

Headers: `Content-Type: application/json`, `Title` (the alert title; encoded as RFC 2047 `=?UTF-8?B?…?=` when it contains non-ASCII characters), `Tags: battery` and `Click` (the same `url`). The hub waits up to 10 seconds for an answer; anything other than a 2xx counts as a failure.

### ntfy

Use your topic URL, for example `https://ntfy.sh/my-canvas-battery`, as the webhook. ntfy takes the `Title`, `Tags` and `Click` headers as they are, so you get a titled notification with a battery icon that opens the Canvas when tapped. By default, however, ntfy shows the request body as the message, which here is the raw JSON. To show only the text, use ntfy's templating, which reads fields from the JSON body: add the `tpl` and `m` query parameters to the URL, like this.

```
https://ntfy.sh/my-canvas-battery?tpl=1&m={{.message}}
```

Some clients need the braces URL-encoded (`%7B%7B.message%7D%7D`). The exact syntax can differ between ntfy versions, so check the [ntfy documentation on message templating](https://docs.ntfy.sh/publish/#message-templating) for the one you run.

### Home Assistant

Create an automation with a **webhook trigger**. The webhook ID is the last part of the URL: `http://homeassistant.local:8123/api/webhook/<id>`.

```yaml
automation:
  - alias: Canvas battery low
    trigger:
      - platform: webhook
        webhook_id: canvas_battery_low   # use a long random id
        allowed_methods: [POST]
        local_only: true
    condition:
      - condition: template
        value_template: "{{ trigger.json.event == 'battery_low' }}"
    action:
      - service: notify.mobile_app_my_phone
        data:
          title: "{{ trigger.json.title }}"
          message: "{{ trigger.json.message }}"
          data:
            url: "{{ trigger.json.url }}"
```

### Gotify

Gotify reads `title` and `message` from a JSON body, so the hub's body works as it is. Use the message endpoint with your application token: `https://gotify.example.com/message?token=<app-token>`.

## Send test

**Send test** (admins) sends a test message through both channels: a push to every subscribed device, and the webhook. The result says how many devices were reached and whether the webhook answered. Use it to check a new webhook URL or a new phone.

## When something fails

A push or webhook that fails never delays a Canvas. The failure shows in **Logs → Service errors** as a notification error, with the reason (an unreachable host, a timeout, the status the webhook answered) and whether it was a low-battery alert or a test.
