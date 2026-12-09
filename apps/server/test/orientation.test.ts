import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-orient-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { saveLocalUpload } = await import('../src/lib/images.js');
const { chooseNextImage, getAssignments, getFrame } = await import('../src/lib/display.js');
const { matchOrientation } = await import('../src/lib/selection.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });
afterAll(async () => {
  await app.close();
});

const cand = (id: number, width: number | null, height: number | null) => ({ id, position: id, takenAt: null, width, height });

describe('matching the way a Canvas hangs', () => {
  it('keeps upright pictures for portrait and wide ones for landscape, squares for both', () => {
    const all = [cand(1, 800, 1200), cand(2, 1200, 800), cand(3, 1000, 1000), cand(4, null, null)];
    expect(matchOrientation(all, 'portrait').map((c) => c.id)).toEqual([1, 3, 4]);
    expect(matchOrientation(all, 'landscape').map((c) => c.id)).toEqual([2, 3, 4]);
  });

  it('keeps everything when nothing fits, so the Canvas never stalls', () => {
    const wide = [cand(1, 1200, 800), cand(2, 1600, 900)];
    expect(matchOrientation(wide, 'portrait')).toEqual(wide);
  });

  it('only changes what a schedule picks when it is switched on', async () => {
    const frameId = (await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'openframe', name: 'Staand', width: 1200, height: 1600 } })).json().id as number;
    const collectionId = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Mix', type: 'manual' } })).json().id as number;
    const photo = async (w: number, h: number, name: string) => (await saveLocalUpload(db, await sharp({ create: { width: w, height: h, channels: 3, background: '#808080' } }).jpeg().toBuffer(), `${name}.jpg`)).id;
    const upright = await photo(480, 800, 'upright');
    const wide = await photo(800, 480, 'wide');
    for (const [i, id] of [upright, wide].entries()) db.insert(schema.collectionItems).values({ collectionId, imageId: id, position: i }).run();

    const save = async (matchOrientation: boolean) => {
      const res = await app.inject({ method: 'POST', url: `/api/frames/${frameId}/assignments`, payload: { collectionId, matchOrientation } });
      return res.json().assignment as { id: number; matchOrientation: boolean };
    };
    const picks = (id: number) => {
      const a = getAssignments(db, frameId).find((x) => x.id === id)!;
      return new Set(Array.from({ length: 60 }, () => chooseNextImage(db, getFrame(db, frameId), a)));
    };

    const off = await save(false);
    expect(off.matchOrientation).toBe(false);
    expect(picks(off.id)).toEqual(new Set([upright, wide]));
    db.delete(schema.assignments).run();

    const on = await save(true);
    expect(on.matchOrientation).toBe(true);
    expect(picks(on.id)).toEqual(new Set([upright]));

    // Hang the Canvas the other way and the other picture is the one that fits.
    await app.inject({ method: 'PATCH', url: `/api/frames/${frameId}`, payload: { orientation: 'landscape' } });
    expect(picks(on.id)).toEqual(new Set([wide]));

    // A client that leaves the option out (older app, the one-schedule endpoint) keeps what was set.
    const kept = await app.inject({ method: 'PUT', url: `/api/assignments/${on.id}`, payload: { collectionId } });
    expect(kept.json().assignment.matchOrientation).toBe(true);
    const legacy = await app.inject({ method: 'PUT', url: `/api/frames/${frameId}/assignment`, payload: { collectionId } });
    expect(legacy.json().matchOrientation).toBe(true);
  });
});

describe('a collection whose newest picture is the one to see', () => {
  it('shows the last picture added and not shown yet, whatever the schedule’s order', async () => {
    const frameId = (await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'openframe', name: 'Sterren', width: 1200, height: 1600 } })).json().id as number;
    // Made by hand: creating it through the API would ask NASA.
    const col = db.insert(schema.collections).values({ name: 'APOD', type: 'apod', config: {}, createdAt: Date.now() }).returning().get();
    const day = async (date: string) => {
      const buf = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#203040' } }).jpeg().toBuffer();
      return (await saveLocalUpload(db, buf, `apod-${date}.jpg`, { takenAt: Date.parse(`${date}T12:00:00Z`) })).id;
    };
    const [older, newest, middle] = [await day('2026-12-01'), await day('2026-12-08'), await day('2026-12-05')];
    for (const [i, id] of [older, newest, middle].entries()) db.insert(schema.collectionItems).values({ collectionId: col.id, imageId: id, position: i }).run();
    const a = (await app.inject({ method: 'POST', url: `/api/frames/${frameId}/assignments`, payload: { collectionId: col.id, orderMode: 'sequential' } })).json().assignment as { id: number };
    const assignment = getAssignments(db, frameId).find((x) => x.id === a.id)!;
    const shown = (imageId: number) => db.insert(schema.history).values({ frameId, imageId, shownAt: Date.now(), method: 'push' }).run();

    // The last one added comes first, though its day is older (a random day of the archive).
    expect(chooseNextImage(db, getFrame(db, frameId), assignment)).toBe(middle);
    shown(middle);
    expect(chooseNextImage(db, getFrame(db, frameId), assignment)).toBe(newest);
    shown(newest);
    expect(chooseNextImage(db, getFrame(db, frameId), assignment)).toBe(older);

    // The list tells the app, so the schedule editor does not offer an order that would not apply.
    const list = (await app.inject({ url: '/api/collections' })).json() as { id: number; type: string; showsNewest: boolean }[];
    expect(list.find((c) => c.id === col.id)?.showsNewest).toBe(true);
    expect(list.filter((c) => c.type === 'manual').every((c) => c.showsNewest === false)).toBe(true);
  });
});
