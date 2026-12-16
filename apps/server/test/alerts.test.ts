import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-alerts-'));
process.env.DATA_DIR = dataDir;
delete process.env.AUTH_DISABLED;
delete process.env.ADMIN_PASSWORD;

const sendTest = vi.hoisted(() => vi.fn(async () => ({ push: { sent: 1, failed: 0 }, webhook: 'none' as const })));
vi.mock('../src/lib/notify.js', async (orig) => ({ ...(await orig<typeof import('../src/lib/notify.js')>()), sendTest }));

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });
afterAll(async () => {
  await app.close();
});

const cookieOf = (res: { cookies: { name: string; value: string }[] }) => {
  const c = res.cookies.find((c) => c.name === 'b8hub_session');
  if (!c) throw new Error('no session cookie');
  return `b8hub_session=${c.value}`;
};

const b64 = (n: number, fill: number) => Buffer.alloc(n, fill).toString('base64url');
const K65 = b64(65, 1);
const K65b = b64(65, 2);
const K16 = b64(16, 1);
const K16b = b64(16, 2);

describe('alert routes', () => {
  let admin: string;
  let member: string;
  let memberId: number;
  const sub = { endpoint: 'https://push.example/abc', keys: { p256dh: K65, auth: K16 } };
  const as = (cookie: string | undefined, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });

  beforeAll(async () => {
    admin = cookieOf(await app.inject({ method: 'POST', url: '/api/auth/setup', payload: { username: 'Ana', password: 'secret1' } }));
    const { url } = (await as(admin, 'POST', '/api/invites', { role: 'member' })).json();
    const res = await app.inject({ method: 'POST', url: `/api/auth/invite/${url.split('/invite/')[1]}`, payload: { username: 'luis', password: 'secret2' } });
    member = cookieOf(res);
    memberId = db.select().from(schema.users).where(eq(schema.users.username, 'luis')).get()!.id;
  });

  it('round-trips the settings for an admin', async () => {
    expect((await as(admin, 'GET', '/api/settings/alerts')).json()).toEqual({ enabled: true, threshold: 20, webhook: '' });
    const put = await as(admin, 'PUT', '/api/settings/alerts', { enabled: false, threshold: 30, webhook: 'https://ntfy.sh/x' });
    expect(put.json()).toEqual({ enabled: false, threshold: 30, webhook: 'https://ntfy.sh/x' });
    expect((await as(admin, 'GET', '/api/settings/alerts')).json()).toEqual({ enabled: false, threshold: 30, webhook: 'https://ntfy.sh/x' });
    // Partial update keeps the rest; an empty webhook clears it.
    expect((await as(admin, 'PUT', '/api/settings/alerts', { webhook: '' })).json()).toEqual({ enabled: false, threshold: 30, webhook: '' });
  });

  it('rejects an out-of-range threshold and a non-http webhook, saving nothing', async () => {
    const bad = await as(admin, 'PUT', '/api/settings/alerts', { enabled: true, threshold: 60 });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBeTruthy();
    expect((await as(admin, 'PUT', '/api/settings/alerts', { threshold: 4 })).statusCode).toBe(400);
    expect((await as(admin, 'PUT', '/api/settings/alerts', { threshold: 12.5 })).statusCode).toBe(400);
    expect((await as(admin, 'PUT', '/api/settings/alerts', { enabled: true, webhook: 'ftp://x' })).statusCode).toBe(400);
    expect((await as(admin, 'GET', '/api/settings/alerts')).json().enabled).toBe(false);
  });

  it('keeps the admin endpoints away from members, but shows them the threshold', async () => {
    expect((await as(member, 'GET', '/api/settings/alerts')).statusCode).toBe(403);
    expect((await as(member, 'PUT', '/api/settings/alerts', { threshold: 10 })).statusCode).toBe(403);
    expect((await as(member, 'POST', '/api/settings/alerts/test')).statusCode).toBe(403);
    await as(admin, 'PUT', '/api/settings/alerts', { enabled: true, threshold: 20 });
    expect((await as(member, 'GET', '/api/settings')).json()).toMatchObject({ batteryAlerts: true, batteryAlertThreshold: 20 });
  });

  it('runs the test notification for an admin', async () => {
    const res = await as(admin, 'POST', '/api/settings/alerts/test');
    expect(res.json()).toEqual({ push: { sent: 1, failed: 0 }, webhook: 'none' });
    expect(sendTest).toHaveBeenCalledTimes(1);
  });

  it('serves the VAPID public key to a member, not to the signed-out', async () => {
    const r = await as(member, 'GET', '/api/push/key');
    const key = r.json().publicKey;
    expect(key).toMatch(/^[\w-]{80,90}$/);
    expect((await as(undefined, 'GET', '/api/push/key')).statusCode).toBe(401);
  });

  it('subscribes a member once per endpoint and removes it', async () => {
    expect((await as(member, 'POST', '/api/push/subscribe', sub)).json()).toEqual({ ok: true });
    expect((await as(member, 'POST', '/api/push/subscribe', { ...sub, keys: { p256dh: K65b, auth: K16b } })).json()).toEqual({ ok: true });
    const rows = db.select().from(schema.pushSubscriptions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: memberId, endpoint: sub.endpoint, p256dh: K65b, auth: K16b });

    expect((await as(member, 'DELETE', '/api/push/subscribe', { endpoint: sub.endpoint })).json()).toEqual({ ok: true });
    expect(db.select().from(schema.pushSubscriptions).all()).toHaveLength(0);
  });

  it('rejects incomplete subscriptions and signed-out calls', async () => {
    expect((await as(member, 'POST', '/api/push/subscribe', { endpoint: sub.endpoint })).statusCode).toBe(400);
    expect((await as(member, 'POST', '/api/push/subscribe', { endpoint: sub.endpoint, keys: { p256dh: 'k' } })).statusCode).toBe(400);
    expect((await as(member, 'POST', '/api/push/subscribe', { ...sub, endpoint: 'http://push.example/x' })).statusCode).toBe(400);
    expect((await as(member, 'POST', '/api/push/subscribe', { ...sub, keys: { p256dh: 'k', auth: K16 } })).statusCode).toBe(400);
    expect((await as(member, 'POST', '/api/push/subscribe', { ...sub, keys: { p256dh: K65, auth: 'a' } })).statusCode).toBe(400);
    expect((await as(member, 'DELETE', '/api/push/subscribe', {})).statusCode).toBe(400);
    expect((await as(undefined, 'POST', '/api/push/subscribe', sub)).statusCode).toBe(401);
    expect(db.select().from(schema.pushSubscriptions).all()).toHaveLength(0);
  });
});
