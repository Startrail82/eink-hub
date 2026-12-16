import { eq } from 'drizzle-orm';
import * as webpush from 'web-push';
import { getSetting, schema, setSetting, type DB } from '../db/index.js';
import { hubLang, tr } from '../i18n.js';
import { alertSettings } from './battery-alert.js';
import { externalUrlSetting } from './context.js';
import { httpFailure, networkFailure, ServiceError } from './errors.js';
import { recordServiceError, type ServiceAction } from './servicelog.js';

/** Web Push services ask for a contact; the project page stands in when the hub is not on https. */
const DEFAULT_VAPID_SUBJECT = 'https://yayitazale.github.io/eink-hub/';
const WEBHOOK_TIMEOUT_MS = 10_000;
const PUSH_TIMEOUT_MS = 10_000;

export interface AlertMessage {
  event: 'battery_low' | 'test';
  title: string;
  message: string;
  frame: { id: number; name: string } | null;
  level: number | null;
  threshold: number;
  url: string;
}

/** The VAPID pair identifies this hub to push services; made on first use, then kept so subscriptions stay valid. */
export function vapidKeys(db: DB): { publicKey: string; privateKey: string } {
  const publicKey = getSetting(db, 'vapidPublicKey');
  const privateKey = getSetting(db, 'vapidPrivateKey');
  if (publicKey && privateKey) return { publicKey, privateKey };
  const keys = webpush.generateVAPIDKeys();
  setSetting(db, 'vapidPublicKey', keys.publicKey);
  setSetting(db, 'vapidPrivateKey', keys.privateKey);
  return keys;
}

/** Where a tap on the alert lands. Absolute with an external URL: a webhook reader is outside the app. */
function frameUrl(db: DB, frameId: number): string {
  return `${externalUrlSetting(db)}/frames/${frameId}`;
}

export function batteryMessage(db: DB, frame: { id: number; name: string }, level: number): AlertMessage {
  const lang = hubLang(db);
  return {
    event: 'battery_low',
    title: tr(lang, 'battery_low_title', { name: frame.name }),
    message: tr(lang, 'battery_low_body', { name: frame.name, level }),
    frame: { id: frame.id, name: frame.name },
    level,
    threshold: alertSettings(db).threshold,
    url: frameUrl(db, frame.id),
  };
}

function testMessage(db: DB): AlertMessage {
  const lang = hubLang(db);
  return {
    event: 'test',
    title: tr(lang, 'alert_test_title'),
    message: tr(lang, 'alert_test_body'),
    frame: null,
    level: null,
    threshold: alertSettings(db).threshold,
    url: externalUrlSetting(db) || '/',
  };
}

/** Header values must be ASCII here (fetch rejects non-Latin-1, and ASCII is all ntfy reads raw); anything else goes as RFC 2047 (ntfy decodes it), the full text stays in the body. */
function headerValue(text: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7f]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

/** POST the alert as JSON; the headers make ntfy-style services show it as a notification. */
export async function sendWebhook(url: string, msg: AlertMessage, fetchImpl: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Title: headerValue(msg.title), Tags: 'battery', Click: headerValue(msg.url) },
      body: JSON.stringify(msg),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
  } catch (err) {
    throw new ServiceError('notifications', `Webhook request failed: ${(err as Error).message}`, networkFailure('Webhook', err));
  }
  if (!res.ok) throw new ServiceError('notifications', `Webhook answered ${res.status}`, httpFailure('Webhook', res.status));
}

/**
 * Send to every subscribed browser; a subscription the push service reports gone (404/410) is
 * dropped. Any other failure is passed (the first one only, so a send makes one Logs row however
 * many browsers are subscribed) to onError.
 */
export async function sendPush(db: DB, msg: AlertMessage, onError?: (err: unknown) => void): Promise<{ sent: number; failed: number }> {
  const subs = db.select().from(schema.pushSubscriptions).all();
  if (!subs.length) return { sent: 0, failed: 0 };
  const { publicKey, privateKey } = vapidKeys(db);
  const ext = externalUrlSetting(db);
  const options = { timeout: PUSH_TIMEOUT_MS, vapidDetails: { subject: ext.startsWith('https://') ? ext : DEFAULT_VAPID_SUBJECT, publicKey, privateKey } };
  const payload = JSON.stringify({ title: msg.title, body: msg.message, url: msg.url, tag: msg.frame ? `battery-${msg.frame.id}` : 'test' });
  let sent = 0;
  let failed = 0;
  let reported = false;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, options);
        sent++;
      } catch (err) {
        failed++;
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, s.id)).run();
        else if (!reported) {
          reported = true;
          onError?.(
            new ServiceError(
              'notifications',
              `Push failed: ${(err as Error).message ?? status ?? 'unknown'}`,
              typeof status === 'number' ? httpFailure('Push service', status) : networkFailure('Push service', err),
            ),
          );
        }
      }
    }),
  );
  return { sent, failed };
}

/** Both channels run apart: one failing never stops the other, and failures go to Logs, not to the caller. */
export async function notifyBatteryLow(db: DB, frameId: number, level: number): Promise<void> {
  const frame = db.select({ id: schema.frames.id, name: schema.frames.name }).from(schema.frames).where(eq(schema.frames.id, frameId)).get();
  if (!frame) return;
  const msg = batteryMessage(db, frame, level);
  const { webhook } = alertSettings(db);
  const results = await Promise.allSettled([sendPush(db, msg, (err) => logError(db, err, 'battery_alert', frameId)), webhook ? sendWebhook(webhook, msg) : Promise.resolve()]);
  logFailures(db, results, 'battery_alert', frameId);
}

function logError(db: DB, err: unknown, action: ServiceAction, frameId?: number) {
  recordServiceError(db, err, { action, service: 'notifications', ...(frameId !== undefined ? { frameId } : {}) });
}

function logFailures(db: DB, results: PromiseSettledResult<unknown>[], action: ServiceAction, frameId?: number) {
  for (const r of results) if (r.status === 'rejected') logError(db, r.reason, action, frameId);
}

/** The "send test" button: a message through both channels, with what each did. */
export async function sendTest(db: DB): Promise<{ push: { sent: number; failed: number }; webhook: 'ok' | 'none' | 'error' }> {
  const msg = testMessage(db);
  const { webhook } = alertSettings(db);
  const [push, hook] = await Promise.allSettled([sendPush(db, msg, (err) => logError(db, err, 'alert_test')), webhook ? sendWebhook(webhook, msg) : Promise.resolve()]);
  logFailures(db, [push, hook], 'alert_test');
  return {
    push: push.status === 'fulfilled' ? push.value : { sent: 0, failed: 0 },
    webhook: !webhook ? 'none' : hook.status === 'fulfilled' ? 'ok' : 'error',
  };
}
