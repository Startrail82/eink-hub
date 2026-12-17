import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-virtual-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema, migrations } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { saveLocalUpload } = await import('../src/lib/images.js');
const { adminOnly } = await import('../src/auth/index.js');
const { redactUrl } = await import('../src/lib/redact.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });
let imageId: number;

beforeAll(async () => {
  const photo = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#c63d3d' } }).jpeg().toBuffer();
  imageId = (await saveLocalUpload(db, photo, 'red.jpg')).id;
});

afterAll(async () => {
  await app.close();
});

const addVirtual = async (payload: Record<string, unknown> = {}) => {
  const res = await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'virtual', ...payload } });
  expect(res.statusCode).toBe(200);
  return res.json() as { id: number; upstreamToken: string; name: string; kind: string; mode: string; config: Record<string, unknown> };
};
const row = (id: number) => db.select().from(schema.frames).where(eq(schema.frames.id, id)).get()!;

/** A browser: keeps the key it was given, as the kiosk page does. */
function screen(token: string) {
  let key = '';
  const headers = () => (key ? { 'x-kiosk-key': key } : {});
  return {
    pair: async () => {
      const res = await app.inject({ method: 'POST', url: `/v/${token}/pair`, headers: headers() });
      if (res.json().key) key = res.json().key;
      return res;
    },
    page: () => app.inject({ url: `/v/${token}`, headers: headers() }),
    display: (q = '') => app.inject({ url: `/v/${token}/display?${q}`, headers: headers() }),
    get: (url: string, extra: Record<string, string> = {}) => app.inject({ url, headers: { ...headers(), ...extra } }),
    get key() {
      return key;
    },
  };
}

/** A Virtual frame with its screen already paired. */
async function paired(payload: Record<string, unknown> = {}) {
  const f = await addVirtual(payload);
  const s = screen(f.upstreamToken);
  expect((await s.pair()).statusCode).toBe(200);
  return { f, s };
}

describe('Virtual frames', () => {
  it('is added as a pull frame that takes its size from the browser, with pairing open', async () => {
    const f = await addVirtual();
    expect(f).toMatchObject({ kind: 'virtual', mode: 'pull', name: 'Virtual frame', config: { sizeMode: 'auto' } });
    expect(f.config.pairUntil as number).toBeGreaterThan(Date.now());
    expect((await addVirtual()).name).toBe('Virtual frame 2');
  });

  it('forgets the screen size set for the old screen when a new one pairs', async () => {
    const { f, s } = await paired();
    await s.display('w=1000&h=700');
    expect((await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { diagonal: 32 } })).statusCode).toBe(200);
    expect(row(f.id).diagonal).toBe(32);

    // The same screen pairing again keeps what was set for it.
    expect((await s.pair()).statusCode).toBe(200);
    expect(row(f.id).diagonal).toBe(32);

    // A different browser takes over: its window matches no known panel, so the size is unknown.
    await app.inject({ method: 'POST', url: `/api/frames/${f.id}/pair` });
    const next = screen(f.upstreamToken);
    expect((await next.pair()).statusCode).toBe(200);
    expect((await next.display('w=1875&h=3838')).statusCode).toBe(200);
    const shown = (await app.inject({ url: '/api/frames' })).json().find((x: { id: number }) => x.id === f.id);
    expect(shown).toMatchObject({ diagonal: null, diagonalSource: null, width: 1875, height: 3838, resolutionReported: true });
  });

  it('pairs the first browser only, and serves nobody else', async () => {
    const f = await addVirtual({ name: 'Kitchen <tablet>' });
    const a = screen(f.upstreamToken);
    const b = screen(f.upstreamToken);
    // Before pairing: the page says nothing about the Canvas, and nothing is shown.
    const before = await a.page();
    expect(before.statusCode).toBe(200);
    expect(before.headers['cache-control']).toBe('no-store');
    expect(before.body).toContain('<title>E-Ink Hub</title>');
    expect((await a.display('w=800&h=600')).json()).toEqual({ error: 'not_paired', pairing: true });

    const pairing = await a.pair();
    expect(pairing.json().key).toBeTruthy();
    const cookie = pairing.cookies.find((c) => c.name === `eink_vf_${f.id}`);
    expect(cookie).toMatchObject({ httpOnly: true, path: '/v/', sameSite: 'Lax' });
    expect((await a.page()).body).toContain('<title>Kitchen &#60;tablet&#62;</title>');
    expect((await a.display('w=800&h=600')).statusCode).toBe(200);
    // The cookie alone works too.
    expect((await app.inject({ url: `/v/${f.upstreamToken}/display?w=800&h=600`, cookies: { [cookie!.name]: cookie!.value } })).statusCode).toBe(200);

    // Pairing closed with the first screen: the same link is useless elsewhere.
    expect((await b.pair()).statusCode).toBe(403);
    expect((await b.display('w=800&h=600')).json()).toEqual({ error: 'not_paired', pairing: false });
    expect((await app.inject({ url: '/v/not-a-token' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/v/not-a-token/pair' })).statusCode).toBe(404);
    // The key is never sent to the UI.
    expect(JSON.stringify((await app.inject({ url: `/api/frames/${f.id}` })).json())).not.toContain(a.key);
    expect((await app.inject({ url: `/api/frames/${f.id}` })).json().config).not.toHaveProperty('kioskKeyHash');
  });

  it('pairs another screen when asked, and unpairs', async () => {
    const { f, s: a } = await paired();
    const b = screen(f.upstreamToken);
    expect(adminOnly('POST', `/api/frames/${f.id}/pair`)).toBe(true);
    expect(adminOnly('POST', `/api/frames/${f.id}/unpair`)).toBe(true);
    const open = (await app.inject({ method: 'POST', url: `/api/frames/${f.id}/pair` })).json();
    expect(open.config.pairUntil).toBeGreaterThan(Date.now());
    // The old screen keeps working until the new one pairs.
    expect((await a.display('w=800&h=600')).statusCode).toBe(200);
    expect((await b.pair()).statusCode).toBe(200);
    expect((await a.display('w=800&h=600')).statusCode).toBe(401);
    expect((await b.display('w=800&h=600')).statusCode).toBe(200);

    const off = (await app.inject({ method: 'POST', url: `/api/frames/${f.id}/unpair` })).json();
    expect(off.config).not.toHaveProperty('pairedAt');
    expect((await b.display('w=800&h=600')).json()).toEqual({ error: 'not_paired', pairing: false });
  });

  it('takes the window size, shows the welcome, then nothing new until a photo is sent', async () => {
    const { f, s } = await paired();
    const display = (q: string) => s.display(q).then((r) => r.json());

    const first = await display('w=1280&h=800');
    expect(first).toMatchObject({ action: 'show' });
    expect(first.image_url).toMatch(new RegExp(`^/v/${f.upstreamToken}/r/[a-f0-9]{40}\\.jpg$`));
    expect(first.next_poll_s).toBeGreaterThanOrEqual(10);
    expect(first.next_poll_s).toBeLessThanOrEqual(30);
    expect(row(f.id)).toMatchObject({ width: 800, height: 1280, orientation: 'landscape', online: true });

    const img = await s.get(first.image_url);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect((await sharp(img.rawPayload).metadata()).width).toBe(1280);
    // Renders are for the paired screen only.
    expect((await app.inject({ url: first.image_url })).statusCode).toBe(404);

    // The page already shows it.
    expect(await display(`w=1280&h=800&current=${first.id}`)).toMatchObject({ action: 'none' });
    // A reload (nothing on screen yet) gets the same picture again.
    expect(await display('w=1280&h=800')).toMatchObject({ action: 'show', id: first.id });

    await app.inject({ method: 'POST', url: `/api/frames/${f.id}/display`, payload: { imageId } });
    const photo = await display(`w=1280&h=800&current=${first.id}`);
    expect(photo.action).toBe('show');
    expect(photo.id).not.toBe(first.id);
    expect(row(f.id).currentImageId).toBe(imageId);

    // Turned sideways: the same photo, drawn again for the new shape.
    const turned = await display(`w=800&h=1280&current=${photo.id}`);
    expect(turned.action).toBe('show');
    expect(turned.id).not.toBe(photo.id);
    expect(row(f.id).orientation).toBe('portrait');
  });

  it('changes at the scheduled time, not minutes early as a frame on a battery does', async () => {
    const { f, s } = await paired();
    await s.display('w=1280&h=800');
    const col = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'On time', type: 'manual', imageIds: [imageId] } })).json().id as number;
    const a = (await app.inject({ method: 'POST', url: `/api/frames/${f.id}/assignments`, payload: { collectionId: col, schedule: { kind: 'interval', hours: 1 } } })).json().assignment;
    const setNext = (ms: number) => db.update(schema.assignments).set({ nextChange: Date.now() + ms }).where(eq(schema.assignments.id, a.id)).run();

    // Five minutes to go: a battery frame would change already, a browser waits.
    setNext(5 * 60_000);
    const early = await s.display('w=1280&h=800').then((r) => r.json());
    expect(row(f.id).currentImageId).toBeNull();
    // It checks again right at the change.
    expect(early.next_poll_s).toBeLessThanOrEqual(30);

    setNext(-1000);
    await s.display('w=1280&h=800');
    expect(row(f.id).currentImageId).toBe(imageId);
  });

  it('keeps a size set by hand', async () => {
    const { f, s } = await paired();
    const patch = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { config: { sizeMode: 'manual' }, width: 600, height: 448 } });
    expect(patch.statusCode).toBe(200);
    await s.display('w=1920&h=1080');
    expect(row(f.id)).toMatchObject({ width: 448, height: 600 });
  });

  it('has an image link only when switched on, with a token of its own', async () => {
    const f = await addVirtual();
    expect(adminOnly('POST', `/api/frames/${f.id}/image-link`)).toBe(true);
    expect(f.config).not.toHaveProperty('imageToken');
    const on = (await app.inject({ method: 'POST', url: `/api/frames/${f.id}/image-link`, payload: { enabled: true } })).json();
    const token = on.config.imageToken as string;
    expect(token).toBeTruthy();
    expect(token).not.toBe(f.upstreamToken);
    // The kiosk link's token is not an image link.
    expect((await app.inject({ url: `/v/img/${f.upstreamToken}` })).statusCode).toBe(404);

    await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { config: { format: { type: 'png', palette: 'spectra6' } } } });
    await app.inject({ method: 'POST', url: `/api/frames/${f.id}/display`, payload: { imageId } });
    // The first visit is the welcome picture; the queued photo still comes next.
    expect((await app.inject({ url: `/v/img/${token}.png?w=800&h=480` })).statusCode).toBe(200);
    const res = await app.inject({ url: `/v/img/${token}.png?w=800&h=480` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(row(f.id).currentImageId).toBe(imageId);
    // Unchanged since the last fetch.
    const again = await app.inject({ url: `/v/img/${token}`, headers: { 'if-none-match': String(res.headers['etag']) } });
    expect(again.statusCode).toBe(304);

    // Switched on again: a new token, the old image link stops working. Off: none.
    const renewed = (await app.inject({ method: 'POST', url: `/api/frames/${f.id}/image-link`, payload: { enabled: true } })).json().config.imageToken;
    expect(renewed).not.toBe(token);
    expect((await app.inject({ url: `/v/img/${token}` })).statusCode).toBe(404);
    await app.inject({ method: 'POST', url: `/api/frames/${f.id}/image-link`, payload: { enabled: false } });
    expect((await app.inject({ url: `/v/img/${renewed}` })).statusCode).toBe(404);
  });

  it('only Virtual frames pair or get an image link', async () => {
    const of = await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'openframe', width: 800, height: 480 } });
    expect((await app.inject({ method: 'POST', url: `/api/frames/${of.json().id}/pair` })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/frames/${of.json().id}/image-link`, payload: { enabled: true } })).statusCode).toBe(400);
  });

  it('keeps tokens out of the logs', () => {
    expect(redactUrl('/v/AbC_d-9/display?w=1&h=2')).toBe('/v/<token>/display?w=1&h=2');
    expect(redactUrl('/v/img/AbC.png?w=1')).toBe('/v/img/<token>?w=1');
    expect(redactUrl('/u/img/AbC/' + 'a'.repeat(40) + '_P.jpg')).toBe('/u/img/<token>/' + 'a'.repeat(40) + '_P.jpg');
    expect(redactUrl('/api/frames/3')).toBe('/api/frames/3');
  });

  it('turns old Test Canvases into Virtual frames', () => {
    const file = path.join(dataDir, 'old.db');
    const old = new Database(file);
    for (const m of migrations.slice(0, 17)) old.exec(m);
    old.pragma('user_version = 17');
    const insert = old.prepare('INSERT INTO frames (name, host, upstream_token, created_at, mode, ble_mac) VALUES (?, ?, ?, ?, ?, ?)');
    const sim = insert.run('Test Canvas', '127.0.0.1:41234', 'sim-token', 1, 'push', 'AA:BB:CC:DD:EE:FF').lastInsertRowid;
    const real = insert.run('Salón', '192.168.1.6', 'real-token', 1, 'push', null).lastInsertRowid;
    old.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('simulators', JSON.stringify([{ frameId: Number(sim), port: 41234, name: 'Test Canvas' }]));
    old.close();

    const migrated = openDb(file);
    const get = (id: number | bigint) => migrated.select().from(schema.frames).where(eq(schema.frames.id, Number(id))).get()!;
    expect(get(sim)).toMatchObject({ kind: 'virtual', mode: 'pull', host: 'virtual', bleMac: null, name: 'Test Canvas', upstreamToken: 'sim-token', config: { sizeMode: 'auto' } });
    expect(get(real)).toMatchObject({ kind: 'bloomin8', mode: 'push', host: '192.168.1.6' });
    expect(migrated.select().from(schema.settings).where(eq(schema.settings.key, 'simulators')).get()).toBeUndefined();
  });

  it('clears the upload day given as the date of an upload with no date of its own', () => {
    const file = path.join(dataDir, 'dated.db');
    const old = new Database(file);
    for (const m of migrations.slice(0, 18)) old.exec(m);
    old.pragma('user_version = 18');
    const insert = old.prepare('INSERT INTO images (source, original_name, taken_at, created_at) VALUES (?, ?, ?, ?)');
    const day = 1_765_000_000_000;
    const id = (...row: [string, string, number | null, number]) => Number(insert.run(...row).lastInsertRowid);
    const rows = {
      screenshot: id('local', 'screenshot.png', day, day),
      nextMs: id('local', 'web.jpg', day, day + 1),
      exif: id('local', 'holiday.jpg', Date.UTC(2019, 9, 6), day),
      ai: id('local', 'ai-3-202612101200.png', day, day),
      weather: id('local', 'weather-4-202612101200.png', day, day),
      apod: id('local', 'apod-2026-12-10.jpg', Date.UTC(2026, 11, 10), Date.UTC(2026, 11, 10, 7)),
      immich: id('immich', 'IMG_1.jpg', day, day),
    };
    old.close();

    const migrated = openDb(file);
    const taken = (rowId: number) => migrated.select().from(schema.images).where(eq(schema.images.id, rowId)).get()!.takenAt;
    expect([taken(rows.screenshot), taken(rows.nextMs)]).toEqual([null, null]);
    expect(taken(rows.exif)).toBe(Date.UTC(2019, 9, 6));
    expect([taken(rows.ai), taken(rows.weather), taken(rows.immich)]).toEqual([day, day, day]);
    expect(taken(rows.apod)).toBe(Date.UTC(2026, 11, 10));
  });
});
