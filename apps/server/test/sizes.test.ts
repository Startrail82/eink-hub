import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-sizes-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { inferDiagonal } = await import('../src/device/sizes.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });

afterAll(async () => {
  await app.close();
});

describe('inferDiagonal', () => {
  it('reads the E Ink part number', () => {
    expect(inferDiagonal({ model: 'EL133UF1', width: 1, height: 1 })).toBe(13.3);
    expect(inferDiagonal({ model: 'EL073TF1', width: 1, height: 1 })).toBe(7.3);
    expect(inferDiagonal({ model: 'EL285QF1', width: 1, height: 1 })).toBe(28.5);
  });

  it('reads inches from the model name', () => {
    expect(inferDiagonal({ model: 'AI Art Frame 31.5"', width: 1, height: 1 })).toBe(31.5);
  });

  it('falls back to known resolutions, then gives up', () => {
    expect(inferDiagonal({ model: null, width: 800, height: 480 })).toBe(7.3);
    expect(inferDiagonal({ model: 'FAKE', width: 1200, height: 1600 })).toBe(13.3);
    expect(inferDiagonal({ model: null, width: 2160, height: 3060 })).toBe(28.5);
    expect(inferDiagonal({ model: null, width: 600, height: 448 })).toBeNull();
  });
});

describe('frame size and appearance', () => {
  const insert = (values: Partial<typeof schema.frames.$inferInsert> = {}) =>
    db
      .insert(schema.frames)
      .values({ name: 'Test', host: '127.0.0.1:1', model: 'EL133UF1', upstreamToken: String(Math.random()), createdAt: Date.now(), ...values })
      .returning()
      .get();

  it('guesses the size from the resolution until one is set by hand', async () => {
    const f = insert({ model: null, width: 480, height: 800 });
    let res = await app.inject({ url: `/api/frames/${f.id}` });
    expect(res.json()).toMatchObject({ diagonal: 7.3, diagonalSource: 'guess', appearance: {} });

    res = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { diagonal: 28.54 } });
    expect(res.json()).toMatchObject({ diagonal: 28.5, diagonalSource: 'set' });

    res = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { diagonal: 2 } });
    expect(res.statusCode).toBe(400);

    // Cleared: guessed again, now from the resolution 28.5" brought along.
    res = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { diagonal: null } });
    expect(res.json()).toMatchObject({ diagonal: 28.5, diagonalSource: 'guess', width: 2160, height: 3060 });
  });

  it('a size the panel part number gives is detected, and stays', async () => {
    const f = insert({ model: 'EL285QF1' });
    let res = await app.inject({ url: `/api/frames/${f.id}` });
    expect(res.json()).toMatchObject({ diagonal: 28.5, diagonalSource: 'part' });
    res = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { diagonal: 13.3 } });
    expect(res.json()).toMatchObject({ diagonal: 28.5, diagonalSource: 'part' });
    // Its resolution is still the user's to set, if the Canvas doesn't report it.
    res = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { width: 2160, height: 3060 } });
    expect(res.json()).toMatchObject({ diagonal: 28.5, width: 2160, height: 3060 });
  });

  it('merges valid appearance fields and ignores the rest', async () => {
    const f = insert();
    let res = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { appearance: { color: 'walnut', style: 'classic' } } });
    expect(res.json().appearance).toEqual({ color: 'walnut', style: 'classic' });

    res = await app.inject({ method: 'PATCH', url: `/api/frames/${f.id}`, payload: { appearance: { mat: false, color: 'pink', style: 'baroque' } } });
    expect(res.json().appearance).toEqual({ color: 'walnut', style: 'classic', mat: false });
  });
});

describe('resolution and size', () => {
  const insert = (values: Partial<typeof schema.frames.$inferInsert> = {}) =>
    db
      .insert(schema.frames)
      .values({ name: 'Res', host: '127.0.0.1:1', upstreamToken: String(Math.random()), createdAt: Date.now(), ...values })
      .returning()
      .get();
  const patch = (id: number, payload: Record<string, unknown>) => app.inject({ method: 'PATCH', url: `/api/frames/${id}`, payload });

  it('maps known sizes to their resolution, and reads what the device reported', async () => {
    const { resolutionForDiagonal, reportedResolution } = await import('../src/device/sizes.js');
    expect(resolutionForDiagonal(28.5)).toEqual({ width: 2160, height: 3060 });
    expect(resolutionForDiagonal(13.3)).toEqual({ width: 1200, height: 1600 });
    expect(resolutionForDiagonal(10)).toBeNull();
    expect(resolutionForDiagonal(null)).toBeNull();
    expect(reportedResolution({ lastInfo: { width: 1600, height: 1200 } })).toEqual({ width: 1200, height: 1600 });
    expect(reportedResolution({ lastInfo: { battery: 80 } })).toBeNull();
    expect(reportedResolution({ lastInfo: null })).toBeNull();
  });

  it('a sync keeps the resolution unless the Canvas reports one', async () => {
    const { infoToFrame } = await import('../src/device/drivers/bloomin8.js');
    // The part number doesn't decide it: the size or the user does.
    expect(infoToFrame({ screen_model: 'EL285QF1' } as never)).not.toHaveProperty('width');
    expect(infoToFrame({ screen_model: 'EL285QF1', width: 1600, height: 1200 } as never)).toMatchObject({ width: 1200, height: 1600 });
  });

  it('a BLOOMIN8 that does not report it: the size decides, and a hand-set one is kept', async () => {
    const f = insert({ model: null });
    let res = await app.inject({ url: `/api/frames/${f.id}` });
    expect(res.json()).toMatchObject({ width: 1200, height: 1600, resolutionReported: false });

    res = await patch(f.id, { diagonal: 28.5 });
    expect(res.json()).toMatchObject({ width: 2160, height: 3060 });

    // "Other": a size and a resolution typed in.
    res = await patch(f.id, { diagonal: 25, width: 2000, height: 1500 });
    expect(res.json()).toMatchObject({ diagonal: 25, width: 1500, height: 2000 });
    // Saving the frame's look again sends the same size: the typed resolution stays.
    res = await patch(f.id, { diagonal: 25, appearance: { color: 'oak' } });
    expect(res.json()).toMatchObject({ width: 1500, height: 2000 });
    // An unknown size alone doesn't change it either.
    res = await patch(f.id, { diagonal: 20 });
    expect(res.json()).toMatchObject({ width: 1500, height: 2000 });

    for (const bad of [{ width: 50, height: 1600 }, { width: 1200 }, { width: 1200.5, height: 1600 }, { width: 5000, height: 1600 }]) {
      res = await patch(f.id, bad);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toMatch(/100 and 4096/);
    }

    // Size cleared: the resolution stays as it is.
    res = await patch(f.id, { diagonal: null });
    expect(res.json()).toMatchObject({ diagonal: null, diagonalSource: null, width: 1500, height: 2000 });

    // What the card sends: a known size and its resolution, adjusted by hand.
    res = await patch(f.id, { diagonal: 13.3, width: 1240, height: 1600 });
    expect(res.json()).toMatchObject({ diagonal: 13.3, width: 1240, height: 1600 });
  });

  it('a BLOOMIN8 that reports it: neither the size nor a typed one changes it', async () => {
    const f = insert({ model: 'EL133UF1', width: 1200, height: 1600, lastInfo: { width: 1200, height: 1600 } });
    // Both detected: the part number's size and the reported resolution stay.
    let res = await patch(f.id, { diagonal: 28.5 });
    expect(res.json()).toMatchObject({ diagonal: 13.3, diagonalSource: 'part', width: 1200, height: 1600, resolutionReported: true });
    res = await patch(f.id, { width: 2160, height: 3060 });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toMatch(/reports its own resolution/);
  });

  it('a SwitchBot only takes its own sizes, and never a typed resolution', async () => {
    const f = insert({ kind: 'switchbot', model: 'AI Art Frame 13.3"', width: 1200, height: 1600 });
    let res = await patch(f.id, { diagonal: 31.5 });
    expect(res.json()).toMatchObject({ width: 1440, height: 2560 });
    res = await patch(f.id, { diagonal: 28.5 });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toMatch(/only comes in 7.3″, 13.3″, 31.5″/);
    res = await patch(f.id, { width: 1200, height: 1600 });
    expect(res.statusCode).toBe(400);
    // Back to automatic keeps what it has.
    res = await patch(f.id, { diagonal: null });
    expect(res.json()).toMatchObject({ width: 1440, height: 2560 });
  });

  it('Open Frame and TRMNL report it on every poll, and the size leaves it alone', async () => {
    const of = (await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'openframe', name: 'OF', width: 800, height: 480 } })).json();
    await app.inject({ url: '/of/v1/display?w=600&h=448', headers: { authorization: `Bearer ${of.upstreamToken}`, host: 'hub.local:8080' } });
    let res = await patch(of.id, { diagonal: 13.3 });
    expect(res.json()).toMatchObject({ width: 448, height: 600, resolutionReported: true });
    expect(res.json().lastInfo).toMatchObject({ width: 600, height: 448 });
    expect(res.json().lastInfo.w).toBeUndefined();

    const tr = insert({ kind: 'trmnl', host: 'trmnl:AA', deviceId: 'AA', mode: 'pull' });
    await app.inject({ url: '/api/display', headers: { 'access-token': tr.upstreamToken, width: '800', height: '480' } });
    res = await patch(tr.id, { diagonal: 13.3 });
    expect(res.json()).toMatchObject({ width: 480, height: 800, resolutionReported: true });
  });
});
