import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const wp = vi.hoisted(() => ({
  generateVAPIDKeys: vi.fn(() => ({ publicKey: 'pub', privateKey: 'priv' })),
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(async (..._a: unknown[]): Promise<unknown> => ({})),
}));
vi.mock('web-push', () => ({ default: wp }));

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-notify-'));
process.env.DATA_DIR = dataDir;

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema, setSetting } = await import('../src/db/index.js');
const { batteryMessage, notifyBatteryLow, sendPush, sendWebhook, vapidKeys } = await import('../src/lib/notify.js');

ensureDirs();
const db = openDb(config.dbPath);

const frame = db
  .insert(schema.frames)
  .values({ name: 'Kitchen', host: '127.0.0.1:1', upstreamToken: 'notify', mode: 'pull', createdAt: Date.now() })
  .returning()
  .get();
const user = db.insert(schema.users).values({ username: 'ana', role: 'admin', createdAt: 1 }).returning().get();
const addSub = (n: number) =>
  db.insert(schema.pushSubscriptions).values({ userId: user.id, endpoint: `https://push.example/${n}`, p256dh: 'k', auth: 'a', createdAt: n }).run();

beforeEach(() => {
  vi.clearAllMocks();
  db.delete(schema.pushSubscriptions).run();
  db.delete(schema.serviceErrors).run();
  setSetting(db, 'batteryAlertWebhook', '');
  setSetting(db, 'externalUrl', '');
});

describe('notify', () => {
  it('webhook body and headers', async () => {
    const msg = batteryMessage(db, frame, 18);
    const f = vi.fn(async () => new Response('ok', { status: 200 }));
    await sendWebhook('https://ntfy.sh/x', msg, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://ntfy.sh/x');
    expect(init.method).toBe('POST');
    const h = init.headers as Record<string, string>;
    expect(h['content-type']).toBe('application/json');
    expect(h.Title).toBe(msg.title);
    expect(h.Tags).toBe('battery');
    expect(JSON.parse(init.body as string)).toEqual(msg);
  });

  it('webhook title with non-Latin characters is RFC 2047 encoded in the header only', async () => {
    const msg = { ...batteryMessage(db, frame, 18), title: 'バッテリー残量低下: 🖼 Cocina' };
    const f = vi.fn(async () => new Response('ok', { status: 200 }));
    await sendWebhook('https://ntfy.sh/x', msg, f as unknown as typeof fetch);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    const h = init.headers as Record<string, string>;
    expect(h.Title).toBe(`=?UTF-8?B?${Buffer.from(msg.title, 'utf8').toString('base64')}?=`);
    expect(h.Title).toMatch(/^[\x00-\x7f]*$/);
    expect(JSON.parse(init.body as string).title).toBe(msg.title);
  });

  it('webhook failure is logged, not thrown', async () => {
    setSetting(db, 'batteryAlertWebhook', 'https://ntfy.sh/x');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('down'))));
    await expect(notifyBatteryLow(db, frame.id, 15)).resolves.toBeUndefined();
    vi.unstubAllGlobals();
    const rows = db.select().from(schema.serviceErrors).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].service).toBe('notifications');
    expect(rows[0].action).toBe('battery_alert');
  });

  it('drops gone subscriptions', async () => {
    addSub(1);
    addSub(2);
    wp.sendNotification.mockRejectedValueOnce({ statusCode: 410 });
    const r = await sendPush(db, batteryMessage(db, frame, 10));
    expect(r).toEqual({ sent: 1, failed: 1 });
    const left = db.select().from(schema.pushSubscriptions).all();
    expect(left).toHaveLength(1);
    expect(left[0].endpoint).toBe('https://push.example/2');
  });

  it('vapid keys are made once', () => {
    for (const key of ['vapidPublicKey', 'vapidPrivateKey']) db.delete(schema.settings).where(eq(schema.settings.key, key)).run();
    const a = vapidKeys(db);
    const b = vapidKeys(db);
    expect(b).toEqual(a);
    expect(wp.generateVAPIDKeys).toHaveBeenCalledTimes(1);
  });

  it('subject', async () => {
    addSub(1);
    setSetting(db, 'externalUrl', 'http://hub.local:8080');
    await sendPush(db, batteryMessage(db, frame, 10));
    expect(wp.setVapidDetails).toHaveBeenLastCalledWith('https://yayitazale.github.io/eink-hub/', expect.any(String), expect.any(String));
    setSetting(db, 'externalUrl', 'https://hub.example');
    await sendPush(db, batteryMessage(db, frame, 10));
    expect(wp.setVapidDetails).toHaveBeenLastCalledWith('https://hub.example', expect.any(String), expect.any(String));
  });
});
