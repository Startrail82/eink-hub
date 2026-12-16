import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-battery-alert-'));
process.env.DATA_DIR = dataDir;

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');

ensureDirs();
const db = openDb(config.dbPath);

describe('migration v22', () => {
  it('v22 adds battery_low_since and push_subscriptions', () => {
    const frame = db
      .insert(schema.frames)
      .values({ name: 'F', host: '127.0.0.1:1', upstreamToken: 'battery-alert', mode: 'pull', createdAt: Date.now() })
      .returning()
      .get();
    expect(frame.batteryLowSince).toBeNull();

    const user = db.insert(schema.users).values({ username: 'ana', role: 'member', createdAt: 1 }).returning().get();
    db.insert(schema.pushSubscriptions)
      .values({ userId: user.id, endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a', createdAt: 1 })
      .run();
    expect(db.select().from(schema.pushSubscriptions).all()).toHaveLength(1);

    db.delete(schema.users).where(eq(schema.users.id, user.id)).run();
    expect(db.select().from(schema.pushSubscriptions).all()).toHaveLength(0);
  });
});
