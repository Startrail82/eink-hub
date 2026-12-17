import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { isBaselineJpeg, renderForFrame, targetSize } from '../src/imaging/pipeline.js';

const landscapePhoto = () =>
  sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#3a7bd5' } }).jpeg({ progressive: true }).toBuffer();

const base = { width: 1200, height: 1600, rotate: 90, bg: '#ffffff' } as const;

describe('renderForFrame', () => {
  for (const fit of ['cover', 'contain', 'blur'] as const) {
    it(`produces a baseline ${fit} JPEG at native portrait resolution`, async () => {
      const out = await renderForFrame(await landscapePhoto(), { ...base, landscape: false, fit });
      const meta = await sharp(out).metadata();
      expect([meta.width, meta.height, meta.channels, meta.isProgressive]).toEqual([1200, 1600, 3, false]);
      expect(isBaselineJpeg(out)).toBe(true);
    });
  }

  it('composes landscape frames sideways then rotates into the portrait buffer', async () => {
    expect(targetSize({ width: 1200, height: 1600, landscape: true })).toEqual({ w: 1600, h: 1200 });
    const out = await renderForFrame(await landscapePhoto(), { ...base, landscape: true, fit: 'cover' });
    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 1600]);
  });

  it('applies a manual crop', async () => {
    const out = await renderForFrame(await landscapePhoto(), {
      ...base,
      landscape: false,
      fit: 'cover',
      crop: { x: 0.3, y: 0, w: 0.5, h: 1 },
    });
    expect((await sharp(out).metadata()).width).toBe(1200);
  });

  it('draws a date caption in white over a dark veil along the bottom', async () => {
    const plain = await renderForFrame(await landscapePhoto(), { ...base, landscape: false, fit: 'cover' });
    const out = await renderForFrame(await landscapePhoto(), { ...base, landscape: false, fit: 'cover', caption: '6 de octubre de 2019' });
    const read = async (buf: Buffer) => {
      const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
      return { info, px: (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)) };
    };
    const [{ px: before }, { px, info }] = [await read(plain), await read(out)];
    const sum = (c: number[]) => c[0] + c[1] + c[2];
    // The bottom edge is darkened across the whole width; the top is the photo as it was.
    expect(sum(px(info.width - 20, info.height - 5))).toBeLessThan(sum(before(info.width - 20, info.height - 5)) * 0.4);
    expect(px(info.width / 2, 20)).toEqual(before(info.width / 2, 20));
    // White text in the bottom-left corner.
    const margin = Math.round(1200 * 0.04);
    const { data } = await sharp(out).extract({ left: margin, top: info.height - margin - 40, width: 200, height: 40 }).raw().toBuffer({ resolveWithObject: true });
    let white = 0;
    for (let i = 0; i < data.length; i += 3) if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) white++;
    expect(white).toBeGreaterThan(50);
  });

  it('detects progressive JPEGs', async () => {
    expect(isBaselineJpeg(await landscapePhoto())).toBe(false);
  });
});
