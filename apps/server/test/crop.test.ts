import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-crop-'));
process.env.AUTH_DISABLED = '1';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });
afterAll(async () => {
  await app.close();
});

const imageId = db.insert(schema.images).values({ source: 'local', originalName: 'a.jpg', createdAt: Date.now() }).returning().get().id;
const frameId = db
  .insert(schema.frames)
  .values({ name: 'F', host: '127.0.0.1:1', upstreamToken: 'crop-token', mode: 'pull', welcomeShown: true, createdAt: Date.now() })
  .returning()
  .get().id;

const put = (crop: unknown) => app.inject({ method: 'PUT', url: `/api/images/${imageId}/crop`, payload: { frameId, crop } });
const saved = async () => (await app.inject({ url: `/api/images/${imageId}/crop?frameId=${frameId}` })).json().crop;

describe('PUT /api/images/:id/crop', () => {
  it('keeps a crop inside the picture, and clears it with null', async () => {
    const crop = { x: 0.1, y: 0.2, w: 0.5, h: 0.6 };
    expect((await put(crop)).statusCode).toBe(200);
    expect(await saved()).toEqual(crop);
    expect((await put(null)).statusCode).toBe(200);
    expect(await saved()).toBeNull();
  });

  it('refuses a crop measured before the cropper had a size (NaN arrives as null), and keeps the saved one (#78)', async () => {
    const good = { x: 0, y: 0, w: 1, h: 1 };
    await put(good);
    for (const bad of [
      { x: null, y: null, w: null, h: null },
      { x: 0, y: 0, w: 0, h: 0.5 },
      { x: 0.6, y: 0, w: 0.6, h: 1 },
      { x: '0', y: 0, w: 1, h: 1 },
      {},
    ]) {
      const res = await put(bad);
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
    }
    expect(await saved()).toEqual(good);
  });
});
