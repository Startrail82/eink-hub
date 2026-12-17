import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-pill-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { renderForFrame } = await import('../src/imaging/pipeline.js');
const { DEFAULT_PILL, INK, isDefaultPill, luminance, resolvePill, veilColours } = await import('../src/imaging/pill.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app } = await buildApp(db, { logger: false });
afterAll(async () => {
  await app.close();
});

type Rgb = [number, number, number];

describe('label colour', () => {
  it('is black unless told otherwise', () => {
    expect(DEFAULT_PILL).toEqual({ bg: 'black' });
    expect(resolvePill()).toEqual(DEFAULT_PILL);
    expect(resolvePill(null)).toEqual(DEFAULT_PILL);
    expect(resolvePill({ bg: 'red' })).toEqual(DEFAULT_PILL);
    expect(isDefaultPill(resolvePill({}))).toBe(true);
  });

  it('keeps black, white and automatic', () => {
    expect(resolvePill({ bg: 'white' })).toEqual({ bg: 'white' });
    expect(resolvePill({ bg: 'auto' })).toEqual({ bg: 'auto' });
    expect(resolvePill({ bg: 'black' })).toEqual({ bg: 'black' });
  });

  it('turns a colour saved before the veil into black or white', () => {
    // The old pickers saved "#rrggbb" with a text colour and an opacity.
    expect(resolvePill({ bg: '#ffffff', text: INK, opacity: 100 } as { bg: string })).toEqual({ bg: 'white' });
    expect(resolvePill({ bg: '#E8C170' })).toEqual({ bg: 'white' });
    expect(resolvePill({ bg: '#112233', text: '#ffffff', opacity: 72 } as { bg: string })).toEqual({ bg: 'black' });
  });

  it('picks the veil and text colours', () => {
    expect(veilColours({ bg: 'black' }, [240, 240, 240], false)).toEqual({ veil: [0, 0, 0], text: '#ffffff' });
    expect(veilColours({ bg: 'white' }, [10, 10, 10], false)).toEqual({ veil: [255, 255, 255], text: INK });
    // Automatic over a dark blue sea: a dark blue veil with white text.
    const overDark = veilColours({ bg: 'auto' }, [20, 40, 90], false);
    expect(overDark.text).toBe('#ffffff');
    expect(luminance(overDark.veil)).toBeLessThan(0.03);
    expect(overDark.veil[2]).toBeGreaterThan(overDark.veil[0]); // keeps the blue
    // Over snow: a light veil with dark text.
    const overLight = veilColours({ bg: 'auto' }, [235, 240, 248], false);
    expect(overLight.text).toBe(INK);
    expect(luminance(overLight.veil)).toBeGreaterThan(0.8);
    // Grey stays neutral.
    const [r, g, b] = veilColours({ bg: 'auto' }, [90, 90, 90], false).veil;
    expect(r).toBe(g);
    expect(g).toBe(b);
    // Palette panels: plain black or white only.
    expect(veilColours({ bg: 'auto' }, [20, 40, 90], true)).toEqual({ veil: [0, 0, 0], text: '#ffffff' });
    expect(veilColours({ bg: 'auto' }, [235, 240, 248], true)).toEqual({ veil: [255, 255, 255], text: INK });
  });
});

describe('the veil on a picture', () => {
  const W = 600;
  const H = 800;
  const render = async (colour: string, opts: { pill?: { bg: 'black' | 'white' | 'auto' }; caption?: unknown } = {}) => {
    const src = await sharp({ create: { width: W, height: H, channels: 3, background: colour } }).png().toBuffer();
    const out = await renderForFrame(src, {
      width: W,
      height: H,
      landscape: false,
      rotate: 0,
      fit: 'cover',
      bg: '#ffffff',
      format: { type: 'png' },
      caption: (opts.caption ?? '23 november 2026') as string,
      ...(opts.pill ? { pill: opts.pill } : {}),
    });
    const { data, info } = await sharp(out).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return (x: number, y: number): Rgb => {
      const i = (y * info.width + x) * 3;
      return [data[i], data[i + 1], data[i + 2]];
    };
  };
  // Below the text, in the margin: where the veil is at full strength and nothing is written.
  const bottom = (px: (x: number, y: number) => Rgb) => px(W - 10, H - 4);

  it('darkens the bottom to a quarter of the picture by default and leaves the top alone', async () => {
    const px = await render('#336699');
    const [r, g, b] = bottom(px);
    expect(Math.abs(r - 0x33 * 0.25)).toBeLessThanOrEqual(2);
    expect(Math.abs(g - 0x66 * 0.25)).toBeLessThanOrEqual(2);
    expect(Math.abs(b - 0x99 * 0.25)).toBeLessThanOrEqual(2);
    expect(px(W / 2, 20)).toEqual([0x33, 0x66, 0x99]);
  });

  it('lightens it in white', async () => {
    const [r, , b] = bottom(await render('#336699', { pill: { bg: 'white' } }));
    expect(Math.abs(r - (0x33 * 0.25 + 255 * 0.75))).toBeLessThanOrEqual(2);
    expect(Math.abs(b - (0x99 * 0.25 + 255 * 0.75))).toBeLessThanOrEqual(2);
  });

  it('goes dark over a dark picture and light over a bright one in automatic', async () => {
    expect(luminance(bottom(await render('#10203a', { pill: { bg: 'auto' } })))).toBeLessThan(0.02);
    expect(luminance(bottom(await render('#f0f4f8', { pill: { bg: 'auto' } })))).toBeGreaterThan(0.8);
  });

  it('reaches higher for a title and text than for a date', async () => {
    const date = await render('#336699');
    const plate = await render('#336699', {
      caption: { title: 'Pillars of Creation', text: 'Towering columns of cold gas and dust in the Eagle Nebula, where new stars are forming. '.repeat(3) },
    });
    // Halfway up the picture neither is touched; a third of the way up only the plate's veil is there.
    expect(date(W - 10, H / 2)).toEqual([0x33, 0x66, 0x99]);
    expect(plate(W - 10, H / 2)).toEqual([0x33, 0x66, 0x99]);
    expect(date(W - 10, Math.round(H * 0.7))).toEqual([0x33, 0x66, 0x99]);
    expect(plate(W - 10, Math.round(H * 0.7))[2]).toBeLessThan(0x99 - 20);
  });
});

describe('Canvas label colour setting', () => {
  it('saves what differs from the default and clears it again', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'openframe', name: 'Pills', width: 1200, height: 1600 } });
    const id = created.json().id as number;
    const set = async (pill: unknown) => (await app.inject({ method: 'PATCH', url: `/api/frames/${id}`, payload: { config: { pill } } })).json().config.pill;
    expect(await set({ bg: 'white' })).toEqual({ bg: 'white' });
    expect(await set({ bg: 'black' })).toBeUndefined(); // the default is not stored
    expect(await set({ bg: 'auto' })).toEqual({ bg: 'auto' });
    expect(await set({ bg: 'nope' })).toBeUndefined();
    expect(await set({ bg: '#f5f5f5', text: '#000000', opacity: 50 })).toEqual({ bg: 'white' });
    expect(await set(null)).toBeUndefined();
  });
});
