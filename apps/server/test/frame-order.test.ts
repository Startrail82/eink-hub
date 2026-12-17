import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, describe, expect, it } from 'vitest';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-order-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { migrations, openDb } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { adminOnly } = await import('../src/auth/index.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });

afterAll(async () => {
  await app.close();
});

const names = async () => (await app.inject({ method: 'GET', url: '/api/frames' })).json<{ id: number; name: string }[]>().map((f) => f.name);
const add = async (name: string) => (await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'virtual', name } })).json<{ id: number }>().id;

describe('Canvas order', () => {
  it('keeps the order Canvases had before the upgrade', () => {
    const file = path.join(dataDir, 'old.db');
    const old = new Database(file);
    // Up to just before the position column: two Canvases, added in this order.
    const v = migrations.findIndex((m) => m.includes('ADD COLUMN position'));
    for (const m of migrations.slice(0, v)) old.exec(m);
    old.pragma(`user_version = ${v}`);
    for (const name of ['First', 'Second'])
      old.prepare("INSERT INTO frames (name, host, upstream_token, created_at) VALUES (?, 'h', ?, 0)").run(name, name);
    old.close();
    const upgraded = openDb(file);
    const rows = upgraded.$client.prepare('SELECT name, position FROM frames ORDER BY position').all();
    expect(rows).toEqual([
      { name: 'First', position: 1 },
      { name: 'Second', position: 2 },
    ]);
    upgraded.$client.close();
  });

  it('lists new Canvases last, and in the order they are put in', async () => {
    const a = await add('A');
    const b = await add('B');
    const c = await add('C');
    expect(await names()).toEqual(['A', 'B', 'C']);

    const res = await app.inject({ method: 'PUT', url: '/api/frames/order', payload: { ids: [c, a, b] } });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ name: string }[]>().map((f) => f.name)).toEqual(['C', 'A', 'B']);
    expect(await names()).toEqual(['C', 'A', 'B']);

    await add('D');
    expect(await names()).toEqual(['C', 'A', 'B', 'D']);
  });

  it('refuses an order that leaves out or repeats a Canvas', async () => {
    const ids = (await app.inject({ method: 'GET', url: '/api/frames' })).json<{ id: number }[]>().map((f) => f.id);
    for (const bad of [ids.slice(1), [...ids, ids[0]], [...ids.slice(1), ids[1]], [...ids.slice(1), 9999], 'nope', undefined]) {
      const res = await app.inject({ method: 'PUT', url: '/api/frames/order', payload: { ids: bad } });
      expect(res.statusCode).toBe(400);
    }
    expect((await app.inject({ method: 'GET', url: '/api/frames' })).json<{ id: number }[]>().map((f) => f.id)).toEqual(ids);
  });

  it('only lets admins change the order', () => {
    expect(adminOnly('PUT', '/api/frames/order')).toBe(true);
    expect(adminOnly('GET', '/api/frames')).toBe(false);
  });
});
