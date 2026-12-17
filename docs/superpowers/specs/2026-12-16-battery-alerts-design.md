# Low-battery alerts (issue #92) — design

## Intent

A battery Canvas that runs flat just stops updating, and nobody notices for days. The hub already
knows every frame's level (`frames.battery`), but it never tells anyone. This change warns the owner:
in the web app (indicator + a popup on entry), as a push notification on their phone through the
installed PWA, and through a generic webhook for hubs that are not served over HTTPS.

## Goals

- A threshold in Settings (default 20 %), on by default.
- Below the threshold: the battery indicator turns red in the overview and the frame detail, and the
  detail shows "Battery low (15 %)".
- A popup on entering the app lists the Canvases below the threshold. Dismissed per crossing.
- One notification per crossing, never on every pull. Re-armed once the level climbs back to
  threshold + 5 % (hysteresis).
- Channels: Web Push (per device, opt-in) and a webhook URL (ntfy, Home Assistant, Gotify…).
- A "Send test" button that fires both channels.

## Non-goals

- Email, per-frame thresholds, other events (frame offline, sync errors). The sender is shaped so a
  channel can be added later, but nothing more is built now.
- Filtering which frames a user is warned about: every subscribed device hears about every frame.

## Anti-goals

- Repeated alerts for the same crossing (a frame that pulls every 15 minutes must not spam).
- Alerts depending on statistics being on: today `recordBattery` returns early when stats are off.
- A broken webhook or push service slowing down or failing a pull/push to a frame.

## Constraints

- Web Push needs a secure context (HTTPS or localhost). On `http://192.168.x.x` the browser offers no
  push at all; the UI says so and points to the webhook. iPhone/iPad need the PWA installed to the
  home screen (iOS 16.4+); the UI hints at that when on iOS outside standalone mode.
- Push goes through the browser vendor's service (Google, Apple, Mozilla): the hub needs outbound
  internet. Payloads are encrypted end to end.
- Migrations are append-only (`apps/server/src/db/index.ts`).
- All UI text in the 18 web locales; the notification text is built server-side in the hub language
  (`apps/server/src/i18n.ts` + `locales/`).

## Approaches considered

- **A. `web-push` npm library — chosen.** The standard Node implementation of RFC 8291 (payload
  encryption) and RFC 8292 (VAPID). Little code of our own; one dependency with a few sub-deps.
- **B. Hand-rolled with `node:crypto`.** No new dependency, but ~150 lines of crypto where a mistake
  fails silently (the push just never arrives), hard to debug on other people's phones. Rejected.
- Channel choice: push only was considered and rejected; many hubs run on plain HTTP on the LAN, and
  the webhook reaches a phone (ntfy app, HA companion) without HTTPS on the hub.

## Design

### Detection — `apps/server/src/lib/battery-alert.ts` (new)

- `checkBattery(ctx, frame, level, now)` is called wherever `frames.battery` is written:
  `markOnline` (`lib/display.ts:75`, push-mode frames) and `recordPull` (`lib/pull.ts:39-45`,
  pull-mode frames). Independent of `statsEnabled`.
- State: new column `frames.battery_low_since INTEGER` (null = armed). Migration appended.
  - level ≤ threshold and `battery_low_since` null → set it to `now`, send the alert.
  - level ≥ threshold + 5 and `battery_low_since` set → clear it (re-armed). No "recovered" message.
  - Non-numeric level / frames without battery → ignored.
  - Alerts disabled → nothing is sent, no popup, and the column is not touched (the indicator still
    turns red below the threshold).
  - Changing the threshold does not fire anything by itself: the next battery report decides.
- Sending is fire-and-forget (not awaited by the frame request); failures go to the service log
  (`lib/servicelog.ts`) so they show in Logs.

### Settings (`settings` table, `/api/settings`, admin only)

- `batteryAlerts` `'1'|'0'` (default on), `batteryAlertThreshold` 5–50 (default 20),
  `batteryAlertWebhook` (http/https URL or empty).
- `vapidPublicKey` / `vapidPrivateKey`: generated on first start if missing, never sent to the client
  except the public key.
- The threshold and on/off are also readable by members (the indicator and popup need them): exposed
  through the existing frames list response or a small read-only field — builder's choice.

### Web Push

- Table `push_subscriptions(id, user_id → users ON DELETE CASCADE, endpoint UNIQUE, p256dh, auth,
  created_at)`.
- Routes (any signed-in user): `GET /api/push/key` (public VAPID key), `POST /api/push/subscribe`
  (upsert by endpoint, bound to `req.user`), `DELETE /api/push/subscribe` (by endpoint).
- `POST /api/alerts/test` (admin): sends a test through both channels, returns per-channel result.
- On send, a 404/410 from the push service deletes that subscription.
- VAPID subject: the external URL when it is https, otherwise the project docs URL
  `https://yayitazale.github.io/eink-hub/` (Apple rejects `mailto:…@localhost`).
- Payload: `{ title, body, url: '/frames/<id>', tag: 'battery-<id>' }`.
- `apps/web/public/sw.js`: `push` → `showNotification(title, { body, tag, icon: '/icon-192.png',
  data: { url } })`; `notificationclick` → focus an open client and navigate, or `openWindow(url)`.
  Bump `CACHE` to `eink-hub-v3`.

### Webhook

- `POST` to the URL, 10 s timeout, JSON body:
  `{ event: 'battery_low', title, message, frame: { id, name }, level, threshold, url }`
  (`event: 'test'` for the test button). Also sends `Title`, `Tags: battery` and `Click` headers, which
  ntfy uses; Gotify reads `title`/`message` from the JSON; Home Assistant gets the whole JSON.
- Docs explain the ntfy and Home Assistant setups.

### Web UI

- `Battery` (`apps/web/src/pages/Frames.tsx:18`): red below the configured threshold instead of the
  hard-coded 20. Frame detail adds the "Battery low (N %)" text next to it.
- Popup on entry (`App.tsx`/`Layout.tsx`): when signed in and some frame has `batteryLowSince`, a
  dialog lists them with links to their detail. "Got it" stores `{frameId: batteryLowSince}` in
  localStorage; the popup shows again only for a new crossing (different `batteryLowSince`).
- Settings → new "Notifications" section:
  - Admin: on/off, threshold, webhook URL, "Send test".
  - Everyone: "Enable notifications on this device" / "Disable" — only when
    `isSecureContext && 'PushManager' in window`; otherwise one line explaining HTTPS is needed and
    the webhook is the alternative. On iOS outside standalone: "Install the app to receive
    notifications".

### Tests

- `battery-alert`: crossing sends once, repeated low levels don't, hysteresis re-arms at +5,
  null/NaN ignored, disabled sends nothing, works with stats off.
- Webhook body/headers and timeout handling (fetch mocked). Push sender with `web-push` mocked,
  410 removes the subscription. Subscribe/unsubscribe routes and admin-only checks.

### Docs

- docs-site guide page for notifications (HTTPS requirement, iOS install, ntfy/HA examples).

## Left to the builder

- Exact Settings layout and copy; whether the threshold reaches members via the frames list or a
  separate field; popup visual (reuse the app's existing dialog component).
