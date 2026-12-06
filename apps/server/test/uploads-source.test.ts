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
    const uploads = await names('/api/images?origin=uploads');
    expect(uploads).toContain('mine.jpg');
    expect(uploads).not.toContain('drawn.png');
    expect(uploads).not.toContain('immich.jpg');
    expect(await names('/api/images')).toEqual(expect.arrayContaining(['drawn.png', 'immich.jpg', 'mine.jpg']));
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

describe('the generic browse API', () => {
  const mine2 = image('second.jpg');
  const ai2 = collection('AI 2', 'ai');
  db.insert(schema.collectionItems).values({ collectionId: ai2.id, imageId: image('made.png').id, position: 0 }).run();

  it('lists the pictures of a source that can browse, as items with a thumbnail', async () => {
    const res = await app.inject({ url: '/api/sources/uploads/items' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: { id: string; name: string; thumb: string }[]; nextPage: number | null };
    expect(body.nextPage).toBeNull();
    expect(body.items.map((i) => i.name)).toContain('second.jpg');
    expect(body.items.map((i) => i.name)).not.toContain('made.png');
    expect(body.items.find((i) => i.name === 'second.jpg')).toMatchObject({ id: String(mine2.id), thumb: `/api/images/${mine2.id}/thumb` });
  });

  it('imports chosen pictures into a hand-picked collection, and refuses what is not there', async () => {
    const hand = collection('Picked', 'manual');
    const ok = await app.inject({ method: 'POST', url: '/api/sources/uploads/import', payload: { ids: [String(mine2.id)], collectionId: hand.id } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().imageIds).toEqual([mine2.id]);
    expect((await app.inject({ url: `/api/images?collectionId=${hand.id}` })).json().total).toBe(1);
    expect((await app.inject({ method: 'POST', url: '/api/sources/uploads/import', payload: { ids: ['999999'] } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/sources/uploads/import', payload: { ids: [] } })).statusCode).toBe(400);
  });

  it('says so when a source cannot browse or does not exist', async () => {
    expect((await app.inject({ url: '/api/sources/ai/items' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/sources/ai/import', payload: { ids: ['1'] } })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/sources/nope/items' })).statusCode).toBe(404);
  });

  it('keeps the Immich routes that clients already use, next to the generic ones', async () => {
    // Immich is not set up here: both ways ask for it the same way (412), so both exist and agree.
    const generic = await app.inject({ url: '/api/sources/immich/items?favorites=1' });
    const old = await app.inject({ method: 'POST', url: '/api/immich/search', payload: { kind: 'metadata', favorites: true } });
    expect([generic.statusCode, old.statusCode]).toEqual([412, 412]);
  });
});
