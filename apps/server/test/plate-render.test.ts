import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-plate-'));
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { renderFor } = await import('../src/lib/images.js');

const db = (ensureDirs(), openDb(config.dbPath));
let app: Awaited<ReturnType<typeof buildApp>>['app'];
let ctx: Awaited<ReturnType<typeof buildApp>>['ctx'];

beforeAll(async () => {
  ({ app, ctx } = await buildApp(db, { logger: false }));
  const file = 'plate.jpg';
  await sharp({ create: { width: 600, height: 800, channels: 3, background: '#3a7bd5' } }).jpeg().toFile(path.join(config.originalsDir, file));
  db.insert(schema.images).values({ source: 'local', filePath: file, createdAt: Date.now() }).run();
});
afterAll(() => app.close());

const frame = () =>
  db.select().from(schema.frames).get() ??
  db.insert(schema.frames).values({ name: 'F', host: '127.0.0.1:1', upstreamToken: 'plate', mode: 'pull', createdAt: Date.now() }).returning().get();
const image = () => db.select().from(schema.images).get()!;
const setText = (v: { title?: string | null; description?: string | null; credit?: string | null }) => db.update(schema.images).set(v).run();

describe('title and text on a picture', () => {
  it('is drawn only when the schedule asks for it and the picture has some', async () => {
    const plain = await renderFor(ctx, image(), frame(), {});
    const plainAsked = await renderFor(ctx, image(), frame(), { showText: true });
    // No title or text: asking for it changes nothing, not even the cache key.
    expect(plainAsked.hash).toBe(plain.hash);

    setText({ title: 'Pillars of Creation', description: 'Columns of gas and dust.', credit: 'NASA' });
    const off = await renderFor(ctx, image(), frame(), {});
    const on = await renderFor(ctx, image(), frame(), { showText: true });
    // Switched off, a picture with a title renders as before.
    expect(off.hash).toBe(plain.hash);
    expect(on.hash).not.toBe(plain.hash);
    expect(Buffer.compare(on.buf, off.buf)).not.toBe(0);
  });

  it('keeps the switch on a schedule', async () => {
    const f = frame();
    const c = db.insert(schema.collections).values({ name: 'C', type: 'manual', createdAt: Date.now() }).returning().get();
    const res = await app.inject({ method: 'POST', url: `/api/frames/${f.id}/assignments`, payload: { collectionId: c.id, showText: true } });
    expect(res.statusCode).toBeLessThan(300);
    expect(db.select().from(schema.assignments).get()?.showText).toBe(true);
  });
});
