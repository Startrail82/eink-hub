import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-uploads-'));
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

const now = Date.now();
const image = (name: string, source: 'local' | 'immich' = 'local') =>
  db.insert(schema.images).values({ source, originalName: name, immichAssetId: source === 'immich' ? name : null, createdAt: now }).returning().get();
const collection = (name: string, type: string) => db.insert(schema.collections).values({ name, type, config: {}, createdAt: now }).returning().get();
const names = async (url: string) => ((await app.inject({ url })).json().items as { originalName: string }[]).map((i) => i.originalName).sort();

describe('the Uploads source', () => {
  const mine = image('mine.jpg');
  const drawn = image('drawn.png');
  image('immich.jpg', 'immich');
  const ai = collection('AI', 'ai');
  db.insert(schema.collectionItems).values({ collectionId: ai.id, imageId: drawn.id, position: 0 }).run();

  it('lists only the pictures you uploaded, not those a source made or took from Immich', async () => {
    expect(await names('/api/images?origin=uploads')).toEqual(['mine.jpg']);
    expect(await names('/api/images')).toEqual(['drawn.png', 'immich.jpg', 'mine.jpg']);
  });

  it('lets you pick them (and Immich pictures) for a hand-picked collection', async () => {
    const hand = collection('Mixed', 'manual');
    const res = await app.inject({ method: 'POST', url: `/api/collections/${hand.id}/items`, payload: { imageIds: [mine.id, drawn.id] } });
    expect(res.statusCode).toBe(200);
    expect(res.json().itemCount).toBe(2);
  });

  it('keeps an automatic collection to its source: no single pictures can be added', async () => {
    const res = await app.inject({ method: 'POST', url: `/api/collections/${ai.id}/items`, payload: { imageIds: [mine.id] } });
    expect(res.statusCode).toBe(400);
  });

  it('does not make an automatic collection of the Uploads source', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'x', type: 'uploads' } });
    expect(res.statusCode).toBe(400);
  });
});
