import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { schema, setSetting } from '../db/index.js';
import { HttpError, type Ctx } from '../lib/context.js';
import { alertSettings } from '../lib/battery-alert.js';
import { sendTest, vapidKeys } from '../lib/notify.js';

interface AlertsBody {
  enabled?: boolean;
  threshold?: number;
  webhook?: string;
}

export function alertRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  // /api/settings/* is admin-only, see adminOnly().
  app.get('/api/settings/alerts', async () => alertSettings(db));

  app.put<{ Body: AlertsBody }>('/api/settings/alerts', async (req) => {
    const b = req.body ?? {};
    // Validate everything before saving anything.
    if (b.threshold !== undefined && !(Number.isInteger(b.threshold) && b.threshold >= 5 && b.threshold <= 50)) throw new HttpError(400, 'alert_threshold_invalid');
    const webhook = typeof b.webhook === 'string' ? b.webhook.trim() : undefined;
    if (webhook && !/^https?:\/\/\S+$/i.test(webhook)) throw new HttpError(400, 'alert_webhook_invalid');
    if (typeof b.enabled === 'boolean') setSetting(db, 'batteryAlerts', b.enabled ? '1' : '0');
    if (b.threshold !== undefined) setSetting(db, 'batteryAlertThreshold', String(b.threshold));
    if (webhook !== undefined) setSetting(db, 'batteryAlertWebhook', webhook);
    return alertSettings(db);
  });

  app.post('/api/settings/alerts/test', async () => sendTest(db));

  // --- Web Push: any signed-in user subscribes their own browser -------------------------------
  app.get('/api/push/key', async () => ({ publicKey: vapidKeys(db).publicKey }));

  app.post<{ Body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } }>('/api/push/subscribe', async (req) => {
    const { endpoint, keys } = req.body ?? {};
    if (typeof endpoint !== 'string' || !endpoint || typeof keys?.p256dh !== 'string' || !keys.p256dh || typeof keys.auth !== 'string' || !keys.auth) {
      throw new HttpError(400, 'push_subscription_invalid');
    }
    // A browser's real subscription: https endpoint, uncompressed P-256 key (65 bytes), auth secret (16 bytes).
    if (!endpoint.startsWith('https://') || Buffer.from(keys.p256dh, 'base64url').length !== 65 || Buffer.from(keys.auth, 'base64url').length !== 16) {
      throw new HttpError(400, 'push_subscription_invalid');
    }
    // AUTH_DISABLED's implicit admin (id 0) has no users row to reference.
    const userId = req.user!.id || null;
    db.insert(schema.pushSubscriptions)
      .values({ userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, createdAt: Date.now() })
      .onConflictDoUpdate({ target: schema.pushSubscriptions.endpoint, set: { userId, p256dh: keys.p256dh, auth: keys.auth } })
      .run();
    return { ok: true };
  });

  app.delete<{ Body: { endpoint?: string } }>('/api/push/subscribe', async (req) => {
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string' || !endpoint) throw new HttpError(400, 'push_subscription_invalid');
    db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, endpoint)).run();
    return { ok: true };
  });
}
