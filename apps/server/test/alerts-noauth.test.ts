import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-alerts-noauth-'));
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });
afterAll(async () => {
  await app.close();
});

it('with AUTH_DISABLED the implicit admin (id 0) subscribes with a NULL user', async () => {
  const sub = { endpoint: 'https://push.example/noauth', keys: { p256dh: Buffer.alloc(65, 1).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') } };
  expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: sub })).statusCode).toBe(200);
  expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: sub })).statusCode).toBe(200);
  const rows = db.select().from(schema.pushSubscriptions).all();
  expect(rows).toHaveLength(1);
  expect(rows[0].userId).toBeNull();
});
