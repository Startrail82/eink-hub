import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { captionLayout, drawCaption, normalizeCaption, paragraph } from '../src/imaging/caption.js';
import { DEFAULT_PILL } from '../src/imaging/pill.js';
import { renderForFrame } from '../src/imaging/pipeline.js';

const blue = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#3a7bd5' } }).png().toBuffer();

async function pixels(buf: Buffer) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3));
  return { px, info };
}
const white = (c: number[]) => c.every((v) => v > 240);

describe('normalizeCaption', () => {
  it('leaves out empty parts and returns null when nothing is left', () => {
    expect(normalizeCaption(null)).toBeNull();
    expect(normalizeCaption('  ')).toBeNull();
    expect(normalizeCaption({ title: ' ', text: '', details: null })).toBeNull();
    expect(normalizeCaption('6 October 2019')).toEqual({ details: '6 October 2019' });
    expect(normalizeCaption({ title: ' Pillars  of\nCreation ', credit: 'NASA' })).toEqual({ title: 'Pillars of Creation', credit: 'NASA' });
  });

  it('is a plate with a title or a text, a pill otherwise', () => {
    expect(captionLayout({ details: 'x' })).toBe('pill');
    expect(captionLayout({ details: 'x', credit: '© Someone' })).toBe('pill');
    expect(captionLayout({ title: 'x' })).toBe('plate');
    expect(captionLayout({ text: 'x' })).toBe('plate');
  });
});

describe('paragraph', () => {
  it('cuts a long text to the number of lines asked for', async () => {
    const long = 'The quick brown fox jumps over the lazy dog. '.repeat(30).trim();
    const two = await paragraph('Ag\nAg', 20, '#000000', 400, 2);
    const cut = await paragraph(long, 20, '#000000', 400, 2);
    expect(cut.info.height).toBeLessThanOrEqual(two.info.height);
    expect(cut.info.width).toBeLessThanOrEqual(400);
    const all = await paragraph(long, 20, '#000000', 400, 50);
    expect(all.info.height).toBeGreaterThan(cut.info.height * 3);
  });

  it('keeps a line with accents whole when it fits', async () => {
    // Accents make the ink taller than a plain line: it must still count as one line.
    const credit = await paragraph('Solo título y crédito', 20, '#000000', 900, 1);
    const roomy = await paragraph('Solo título y crédito', 20, '#000000', 900, 5);
    expect([credit.info.width, credit.info.height]).toEqual([roomy.info.width, roomy.info.height]);
  });
});

describe('drawCaption', () => {
  it('draws only the details as the bottom-left pill, as a plain string did', async () => {
    const img = await blue(1200, 1600);
    const a = await drawCaption(img, '6 October 2019 · Rome, Italy', 1200, 1600, DEFAULT_PILL);
    const b = await drawCaption(img, { details: '6 October 2019 · Rome, Italy' }, 1200, 1600, DEFAULT_PILL);
    expect(Buffer.compare(await sharp(a).raw().toBuffer(), await sharp(b).raw().toBuffer())).toBe(0);
    const { px } = await pixels(a);
    // The pill is short: the bottom-right corner stays the photo.
    expect(white(px(1200 - 60, 1600 - 60))).toBe(false);
  });

  it('draws a title and text as a plate across the bottom', async () => {
    const img = await blue(1200, 1600);
    const out = await drawCaption(
      img,
      {
        title: 'Pillars of Creation',
        text: 'Towering columns of cold gas and dust in the Eagle Nebula, where new stars are forming. '.repeat(6),
        details: '6 October 2019',
        credit: '© NASA, ESA, CSA, STScI',
      },
      1200,
      1600,
      DEFAULT_PILL,
    );
    const { px } = await pixels(out);
    const margin = Math.round(1200 * 0.04);
    // White on both sides of the bottom (a long text makes the plate nearly as wide as the picture)...
    expect(white(px(margin + 40, 1600 - margin - 5))).toBe(true);
    expect(white(px(1200 - margin - 80, 1600 - margin - 40))).toBe(true);
    // ...under the margin it is the photo, and the top of the picture too.
    expect(white(px(600, 1600 - 5))).toBe(false);
    expect(white(px(600, 100))).toBe(false);
    // Text is cut to a few lines: the plate stays in the lower half.
    expect(white(px(margin + 5, 800))).toBe(false);
  });

  it('makes the plate only as wide as a short title', async () => {
    const out = await drawCaption(await blue(1200, 1600), { title: 'La pista roja' }, 1200, 1600, DEFAULT_PILL);
    const { px } = await pixels(out);
    const margin = Math.round(1200 * 0.04);
    expect(white(px(margin + 40, 1600 - margin - 20))).toBe(true);
    expect(white(px(1200 - margin - 40, 1600 - margin - 20))).toBe(false);
  });

  it('renders a plate through the pipeline at the panel size', async () => {
    const src = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#203040' } }).jpeg().toBuffer();
    const out = await renderForFrame(src, {
      width: 1200,
      height: 1600,
      landscape: true,
      rotate: 90,
      fit: 'cover',
      bg: '#ffffff',
      caption: { title: 'A title', text: 'Some text about the picture.' },
      pill: { bg: 'auto', text: '#1d1c1a', opacity: 100 },
      format: { type: 'png', palette: 'spectra6' },
    });
    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 1600]);
  });
});
