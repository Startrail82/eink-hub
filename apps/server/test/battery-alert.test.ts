import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

const notify = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../src/lib/notify.js', () => ({ notifyBatteryLow: notify }));

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-battery-alert-'));
process.env.DATA_DIR = dataDir;

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema, setSetting } = await import('../src/db/index.js');
const { alertSettings, batteryTransition, checkBattery } = await import('../src/lib/battery-alert.js');
const { markOnline } = await import('../src/lib/display.js');
const { servePull } = await import('../src/lib/pull.js');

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

function newFrame() {
  return db
    .insert(schema.frames)
    .values({ name: 'F', host: '127.0.0.1:1', upstreamToken: `t-${Math.random()}`, mode: 'pull', createdAt: Date.now() })
    .returning()
    .get();
}
const lowSince = (id: number) => db.select().from(schema.frames).where(eq(schema.frames.id, id)).get()!.batteryLowSince;

describe('low-battery crossings', () => {
  beforeEach(() => {
    notify.mockClear();
    for (const key of ['batteryAlerts', 'batteryAlertThreshold', 'batteryAlertWebhook']) {
      db.delete(schema.settings).where(eq(schema.settings.key, key)).run();
    }
  });

  it('boundaries', () => {
    expect(batteryTransition(null, 20, 20)).toBe('alert');
    expect(batteryTransition(null, 21, 20)).toBeNull();
    expect(batteryTransition(1, 24, 20)).toBeNull();
    expect(batteryTransition(1, 25, 20)).toBe('rearm');
    expect(batteryTransition(1, 10, 20)).toBeNull();
  });

  it('reads the threshold setting and clamps it to 5-50', () => {
    expect(alertSettings(db).threshold).toBe(20);
    setSetting(db, 'batteryAlertThreshold', '30');
    expect(alertSettings(db).threshold).toBe(30);
    const f = newFrame();
    checkBattery(db, f.id, 30, 1);
    expect(notify).toHaveBeenCalledTimes(1);
    setSetting(db, 'batteryAlertThreshold', '4');
    expect(alertSettings(db).threshold).toBe(5);
    setSetting(db, 'batteryAlertThreshold', '99');
    expect(alertSettings(db).threshold).toBe(50);
    setSetting(db, 'batteryAlertWebhook', 'https://x.example/h');
    expect(alertSettings(db).webhook).toBe('https://x.example/h');
  });

  it('alerts once per crossing', () => {
    const f = newFrame();
    checkBattery(db, f.id, 19, 1000);
    checkBattery(db, f.id, 18, 2000);
    checkBattery(db, f.id, 18, 3000);
    checkBattery(db, f.id, 17, 4000);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(lowSince(f.id)).toBe(1000);
    checkBattery(db, f.id, 30, 5000);
    expect(lowSince(f.id)).toBeNull();
    checkBattery(db, f.id, 15, 6000);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('ignores missing levels and disabled alerts', () => {
    const f = newFrame();
    checkBattery(db, f.id, NaN);
    expect(notify).not.toHaveBeenCalled();
    expect(lowSince(f.id)).toBeNull();
    setSetting(db, 'batteryAlerts', '0');
    checkBattery(db, f.id, 10);
    expect(notify).not.toHaveBeenCalled();
    expect(lowSince(f.id)).toBeNull();
  });

  it('works with statistics off', () => {
    const f = newFrame();
    markOnline(db, f.id, true, { battery: 10 });
    expect(notify).toHaveBeenCalledTimes(1);

    const g = newFrame();
    const ctx = { db, log: { info() {}, warn() {}, error() {}, debug() {} } } as never;
    return servePull(ctx, g, { qrUrl: '', battery: 10 }).then(() => {
      expect(notify).toHaveBeenCalledTimes(2);
      expect(lowSince(g.id)).not.toBeNull();
    });
  });
});

describe('guard', () => {
  it('checkBattery never throws, even when alerting breaks', () => {
    const spy = vi.spyOn(db, 'select').mockImplementation(() => {
      throw new Error('broken');
    });
    expect(() => checkBattery(db, 1, 10)).not.toThrow();
    spy.mockRestore();
  });
});
