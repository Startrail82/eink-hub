# Low-battery alerts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Warn the owner when a Canvas battery drops below a threshold: red indicator, popup on entry, Web Push to installed PWAs, and a generic webhook.

**Architecture:** A new `lib/battery-alert.ts` decides crossings (state in `frames.battery_low_since`) wherever `frames.battery` is written. A new `lib/notify.ts` sends one message through Web Push (`web-push`, VAPID keys in `settings`) and an optional webhook, fire-and-forget, failures into the service log. A new `routes/alerts.ts` serves alert settings, the test button and push subscriptions. The web adds a Notifications card, a popup in `Layout`, and `push`/`notificationclick` in `sw.js`.

**Tech Stack:** Fastify 5, drizzle + better-sqlite3, vitest, React 19 + react-query, `web-push` (new).

**Spec:** `docs/superpowers/specs/2026-12-16-battery-alerts-design.md`

## Global Constraints

- Migrations are append-only: add `v22` at the end of `migrations` in `apps/server/src/db/index.ts`; never edit a shipped one.
- Settings keys: `batteryAlerts` (`'1'|'0'`, default on), `batteryAlertThreshold` (integer 5–50, default 20), `batteryAlertWebhook` (http/https URL or empty), `vapidPublicKey`, `vapidPrivateKey`.
- Hysteresis: re-arm at level ≥ threshold + 5. No "recovered" message.
- Alerts never depend on `statsEnabled`, and a failing channel never delays or fails a frame request.
- `/api/settings/*` is admin-only already (`adminOnly` in `auth/index.ts`); `/api/push/*` is for any signed-in user.
- Every new web string in all 17 web catalogues (`apps/web/src/i18n/*.ts`, `es.ts` defines `Messages`); every new server string in `apps/server/src/i18n.ts` (es, eu, en) and all `apps/server/src/locales/*.ts`. `test/i18n.test.ts` checks completeness and `{var}` parity.
- VAPID subject: the external URL (`externalUrlSetting(db)`) when it starts with `https://`, else `https://yayitazale.github.io/eink-hub/`.
- Webhook: POST, 10 s timeout (`AbortSignal.timeout(10_000)`), JSON body `{ event, title, message, frame, level, threshold, url }`, headers `Title`, `Tags: battery`, `Click`.
- Tests run natively: `export PATH="$HOME/.local/node/bin:$PATH"; npm test -w apps/server; npx tsc -p apps/web --noEmit; npx tsc -p apps/server --noEmit`.
- Commits as `git -c user.name="Joseba Egia" -c user.email=yayitazale@protonmail.com commit …` with the `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` trailer.

## Review Focus

1. **A frame that reports the same low level every 15 minutes** → exactly one alert until it climbs back to threshold + 5 (Task 2 test `alerts once per crossing`).
2. **Level exactly at the threshold, and exactly at threshold + 5** → at 20 % with threshold 20 it alerts; at 24 % it stays low; at 25 % it re-arms (Task 2 test `boundaries`).
3. **Webhook host down or hanging** → the frame request still returns at once; one row in Logs (service `notifications`, action `battery_alert`) (Task 3 test `webhook failure is logged, not thrown`).
4. **A phone uninstalled the PWA (push service answers 410)** → that subscription is deleted, the others still get it (Task 3 test `drops gone subscriptions`).
5. **A member calls the admin endpoints or subscribes twice from the same browser** → 403 on `/api/settings/alerts*`; the second subscribe updates the same row (Task 4 tests).

---

### Task 1: Schema — `battery_low_since` and `push_subscriptions`

**Files:**
- Modify: `apps/server/src/db/index.ts` (append v22), `apps/server/src/db/schema.ts` (`frames`, new `pushSubscriptions`)
- Test: `apps/server/test/battery-alert.test.ts` (new)

**Interfaces:**
- Produces: `frames.batteryLowSince: number | null` (column `battery_low_since INTEGER`); `schema.pushSubscriptions` with `id`, `userId` (`user_id` → `users(id) ON DELETE CASCADE`), `endpoint` (TEXT NOT NULL UNIQUE), `p256dh`, `auth` (TEXT NOT NULL), `createdAt` (`created_at` INTEGER NOT NULL); type `PushSubscriptionRow`.

- [ ] **Step 1: Failing test** — set up the DB the way `test/users.test.ts` does (temp `DATA_DIR`, `openDb(config.dbPath)`); `it('v22 adds battery_low_since and push_subscriptions')`: insert a frame, `expect(frame.batteryLowSince).toBeNull()`; insert a user and a subscription, delete the user, `expect(db.select().from(schema.pushSubscriptions).all()).toHaveLength(0)`.
- [ ] **Step 2: Run** `npm test -w apps/server -- battery-alert` → FAIL (no column).
- [ ] **Step 3: Implement** the v22 migration and the schema entries, with a `// v22: low-battery alerts (#92)…` comment like the others.
- [ ] **Step 4: Run** → PASS; also the full server suite (migration tests count migrations).
- [ ] **Step 5: Commit** `feat(db): battery_low_since and push subscriptions (#92)`.

### Task 2: Crossing detection — `lib/battery-alert.ts`

**Files:**
- Create: `apps/server/src/lib/battery-alert.ts`
- Modify: `apps/server/src/lib/display.ts:75` (`markOnline`), `apps/server/src/lib/pull.ts:39-45` (`servePull`)
- Test: `apps/server/test/battery-alert.test.ts`

**Interfaces:**
- Consumes: Task 1 column; `notifyBatteryLow` from Task 3 (mock it with `vi.mock('../src/lib/notify.js')` here; Task 3 replaces the stub).
- Produces:
  - `alertSettings(db: DB): { enabled: boolean; threshold: number; webhook: string }` — defaults on / 20 / `''`; threshold clamped to 5–50.
  - `batteryTransition(lowSince: number | null, level: number, threshold: number): 'alert' | 'rearm' | null` — pure.
  - `checkBattery(db: DB, frameId: number, level: number, now = Date.now()): void` — non-finite level or disabled → return; `'alert'` → set `batteryLowSince = now`, then `notifyBatteryLow(db, frameId, level).catch(() => {})` (not awaited); `'rearm'` → set it to null.
  - `REARM_MARGIN = 5`.

- [ ] **Step 1: Failing tests**
  - `boundaries`: `batteryTransition(null, 20, 20) === 'alert'`, `batteryTransition(null, 21, 20) === null`, `batteryTransition(1, 24, 20) === null`, `batteryTransition(1, 25, 20) === 'rearm'`, `batteryTransition(1, 10, 20) === null`.
  - `alerts once per crossing`: `checkBattery` with 19, 18, 18, 17 → `notifyBatteryLow` called once, `batteryLowSince` equals the first `now`; then 30 → null; then 15 → called a second time.
  - `ignores missing levels and disabled alerts`: `NaN` → no call, column untouched; `setSetting(db, 'batteryAlerts', '0')` then 10 → no call, column stays null.
  - `works with statistics off`: `statsEnabled` unset, `markOnline(db, id, true, { battery: 10 })` → called once. Same through `servePull(ctx, frame, { qrUrl: '', battery: 10 })`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the module; call `checkBattery` in `markOnline` (when `typeof extra.battery === 'number'`, after the update) and in `servePull` (when `battery !== null`, after the update). Leave `recordBattery` as is.
- [ ] **Step 4: Run** → PASS, full server suite green.
- [ ] **Step 5: Commit** `feat: detect low-battery crossings with hysteresis (#92)`.

### Task 3: Sending — `lib/notify.ts` (push + webhook)

**Files:**
- Create: `apps/server/src/lib/notify.ts`
- Modify: `apps/server/package.json` (add `web-push`, dev `@types/web-push`), `apps/server/src/lib/errors.ts` (`Service` += `'notifications'`), `apps/server/src/lib/servicelog.ts` (`ServiceAction` += `'battery_alert' | 'alert_test'`), `apps/server/src/i18n.ts` + `apps/server/src/locales/*.ts`
- Test: `apps/server/test/notify.test.ts` (new)

**Interfaces:**
- Produces:
  - `vapidKeys(db: DB): { publicKey: string; privateKey: string }` — generates with `webpush.generateVAPIDKeys()` and stores on first call.
  - `interface AlertMessage { event: 'battery_low' | 'test'; title: string; message: string; frame: { id: number; name: string } | null; level: number | null; threshold: number; url: string }`
  - `batteryMessage(db: DB, frame: { id: number; name: string }, level: number): AlertMessage` — text via `tr(hubLang(db), …)`; `url` = `/frames/<id>`, prefixed with `externalUrlSetting(db)` when one is set (the webhook reader is outside the app; the service worker accepts either).
  - `sendWebhook(url: string, msg: AlertMessage, fetchImpl: typeof fetch = fetch): Promise<void>` — throws a `ServiceError` (service `notifications`) on non-2xx or timeout.
  - `sendPush(db: DB, msg: AlertMessage): Promise<{ sent: number; failed: number }>` — payload `JSON.stringify({ title, body: message, url, tag })`, `tag` = `battery-<id>` or `test`; 404/410 deletes that row.
  - `notifyBatteryLow(db: DB, frameId: number, level: number): Promise<void>` — both channels via `Promise.allSettled`; each rejection goes to `recordServiceError(db, err, { action: 'battery_alert', service: 'notifications', frameId })`.
  - `sendTest(db: DB): Promise<{ push: { sent: number; failed: number }; webhook: 'ok' | 'none' | 'error' }>` — `event: 'test'`, action `alert_test`.
- Server message keys: `battery_low_title` ("Battery low: {name}"), `battery_low_body` ("{name} is at {level} %. It will stop updating when it runs out."), `alert_test_title` ("eink-hub test notification"), `alert_test_body` ("Notifications from your hub are working.").

- [ ] **Step 1: Failing tests** (`vi.mock('web-push')`; `fetchImpl` as a `vi.fn`):
  - `webhook body and headers`: `sendWebhook('https://ntfy.sh/x', msg, f)` → `f` called with method `POST`, `content-type: application/json`, `Title` = `msg.title`, `Tags` = `battery`, body parsed equals `msg`.
  - `webhook failure is logged, not thrown`: webhook URL set, `f` rejects → `notifyBatteryLow` resolves and one `service_errors` row has service `notifications`, action `battery_alert`.
  - `drops gone subscriptions`: two subscriptions, `sendNotification` rejects with `{ statusCode: 410 }` for the first → result `{ sent: 1, failed: 1 }`, one row left.
  - `vapid keys are made once`: two `vapidKeys(db)` calls return the same pair, `generateVAPIDKeys` called once.
  - `subject`: with `externalUrl` `http://…` → `setVapidDetails` called with `https://yayitazale.github.io/eink-hub/`; with `https://hub.example` → that.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; `npm i -w apps/server web-push && npm i -D -w apps/server @types/web-push`; add the four keys to all server catalogues.
- [ ] **Step 4: Run** → PASS (incl. `i18n.test.ts`). Keep Task 2's `vi.mock('../src/lib/notify.js')`: it isolates detection from sending.
- [ ] **Step 5: Commit** `feat: send battery alerts through Web Push and a webhook (#92)`.

### Task 4: Routes — `routes/alerts.ts`

**Files:**
- Create: `apps/server/src/routes/alerts.ts`
- Modify: `apps/server/src/app.ts` (register `alertRoutes` next to the others), `apps/server/src/routes/immich.ts` (`GET /api/settings` += `batteryAlerts: boolean`, `batteryAlertThreshold: number` from `alertSettings`)
- Test: `apps/server/test/alerts.test.ts` (new, `buildApp` + `app.inject` as in `users.test.ts`)

**Interfaces:**
- Consumes: `alertSettings` (Task 2), `vapidKeys`, `sendTest` (Task 3).
- Produces (web relies on these shapes):
  - `GET /api/settings/alerts` → `{ enabled: boolean; threshold: number; webhook: string }`
  - `PUT /api/settings/alerts` body `Partial<{ enabled; threshold; webhook }>` → same shape; threshold outside 5–50 or webhook not `http(s)://` → `HttpError(400, 'alert_threshold_invalid' | 'alert_webhook_invalid')` (add both keys server-side).
  - `POST /api/settings/alerts/test` → `sendTest` result.
  - `GET /api/push/key` → `{ publicKey: string }`
  - `POST /api/push/subscribe` body `{ endpoint, keys: { p256dh, auth } }` → `{ ok: true }`; upsert on `endpoint`, `userId = req.user.id`; missing fields → 400.
  - `DELETE /api/push/subscribe` body `{ endpoint }` → `{ ok: true }`.
- [ ] **Step 1: Failing tests**: admin PUT then GET round-trips; threshold 60 → 400; webhook `ftp://x` → 400; member GET `/api/settings/alerts` → 403; member POST `/api/push/subscribe` twice with the same endpoint → one row, owned by the member; DELETE removes it; `GET /api/settings` as member includes `batteryAlertThreshold: 20`. Signed-out POST `/api/push/subscribe` → 401.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Pick the user id the way other routes do (`req.user!.id`); with `AUTH_DISABLED` there is a synthetic user — check `auth/index.ts` and store its id as is.
- [ ] **Step 4: Run** → PASS, full suite + `npx tsc -p apps/server --noEmit`.
- [ ] **Step 5: Commit** `feat: alert settings, test button and push subscription routes (#92)`.

### Task 5: Service worker and push helper

**Files:**
- Modify: `apps/web/public/sw.js` (`CACHE = 'eink-hub-v3'`, `push`, `notificationclick`)
- Create: `apps/web/src/lib/push.ts`

**Interfaces:**
- Produces (`push.ts`):
  - `pushSupport(): 'ok' | 'insecure' | 'ios-install' | 'unsupported'` — `!isSecureContext` → `insecure`; iOS (`/iPad|iPhone|iPod/` or `MacIntel` with touch) and not `matchMedia('(display-mode: standalone)')` → `ios-install`; no `PushManager`/`serviceWorker` → `unsupported`.
  - `currentSubscription(): Promise<PushSubscription | null>`
  - `subscribePush(): Promise<void>` — `Notification.requestPermission()`, `GET /api/push/key`, `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`, POST `subscription.toJSON()`.
  - `unsubscribePush(): Promise<void>` — DELETE then `subscription.unsubscribe()`.
- `sw.js`: `push` → `event.data.json()` → `showNotification(title, { body, tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url } })`; `notificationclick` → close, focus a same-origin client and `navigate(url)`, else `clients.openWindow(url)`.
- [ ] **Step 1:** Implement; `npx tsc -p apps/web --noEmit` passes.
- [ ] **Step 2: Commit** `feat(web): push handling in the service worker (#92)`.

(Not unit-tested: no web test runner. Verified by hand in Task 7.)

### Task 6: Web UI — indicator, popup, Notifications card, Logs labels

**Files:**
- Modify: `apps/web/src/pages/Frames.tsx:18` (`Battery` takes `threshold`), `apps/web/src/pages/FrameDetail.tsx:1128` (pass threshold + "Battery low" text), `apps/web/src/lib/api.ts` (`Frame.batteryLowSince: number | null`; `Settings.batteryAlerts`, `Settings.batteryAlertThreshold`; `ServiceName` += `'notifications'`), `apps/web/src/components/Layout.tsx` (mount `<BatteryPopup />`), `apps/web/src/pages/Settings.tsx` (`<NotificationSettings />` in General for everyone, admin fields inside), `apps/web/src/pages/Logs.tsx` (`SERVICES`, `SERVICE_ICON` = `Bell`), all `apps/web/src/i18n/*.ts`
- Create: `apps/web/src/components/BatteryPopup.tsx`, `apps/web/src/components/NotificationSettings.tsx`

**Interfaces:**
- Consumes: Task 4 shapes, Task 5 helpers, `Modal`, `Card`, `Toggle`, `Field`, `Button`, `useToast` from `components/ui.tsx`, `useSettings`, `useIsAdmin`.
- Produces:
  - `Battery({ value, threshold = 20 }: { value: number | null; threshold?: number })` — red (`text-accent`) at `value <= threshold`.
  - `BatteryPopup` — when `settings.batteryAlerts` and some frame has `batteryLowSince`, and localStorage `batteryPopupSeen` (JSON `Record<frameId, batteryLowSince>`) lacks that exact pair: `Modal` listing those frames (name, level, link to `/frames/:id`); "Got it" records every listed pair.
  - `NotificationSettings` — everyone: push block by `pushSupport()` (`ok` → Enable/Disable this device; `insecure` → HTTPS line + webhook hint; `ios-install` → install hint; `unsupported` → one line). Admin: toggle, threshold (number 5–50), webhook URL, Save, "Send test" (toast summarises `push.sent` and `webhook`).
- Web keys (names fixed, wording per locale): `battery.low` ("Battery low ({level} %)"), `battery.popup_title`, `battery.popup_body`, `battery.popup_ok`, `settings.notifications`, `settings.notify_toggle`, `settings.notify_threshold`, `settings.notify_threshold_hint`, `settings.notify_webhook`, `settings.notify_webhook_hint`, `settings.notify_test`, `settings.notify_test_result`, `settings.push_enable`, `settings.push_disable`, `settings.push_on`, `settings.push_insecure`, `settings.push_ios`, `settings.push_unsupported`, `logs.service_notifications` (match the existing service-name key pattern in `Logs.tsx:useServiceName`), `logs.action_battery_alert`, `logs.action_alert_test`.
- [ ] **Step 1:** Implement; `npx tsc -p apps/web --noEmit` and `npm test -w apps/server -- i18n` pass.
- [ ] **Step 2: Commit** `feat(web): low-battery indicator, popup and notification settings (#92)`.

### Task 7: Docs and end-to-end check

**Files:**
- Create: `docs-site/guide/notifications.md`; Modify: `docs-site/.vitepress/config.*` (sidebar entry after "Logs")

- [ ] **Step 1:** Write the page: what triggers an alert (threshold, once per crossing, +5 % re-arm), push (HTTPS needed, iOS: add to home screen, iOS 16.4+), webhook (body/headers, ntfy URL, Home Assistant webhook trigger, Gotify), test button.
- [ ] **Step 2:** Run the app (`npm run dev` / `scripts` fake frame with battery) and check by hand: popup appears for a frame reported at 10 %, dismiss persists across reloads, a new crossing shows it again; Send test reaches a webhook (e.g. a local `nc -l` or ntfy) and, on an HTTPS/localhost origin, a desktop browser push.
- [ ] **Step 3:** Full verification: `npm test -w apps/server; npx tsc -p apps/web --noEmit; npx tsc -p apps/server --noEmit` all green.
- [ ] **Step 4: Commit** `docs: low-battery notifications guide (#92)`.
