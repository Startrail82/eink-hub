import sharp, { type OverlayOptions } from 'sharp';
import { AUTO, autoPill, type PillStyle } from './pill.js';
import { iconSvg, splitCaption } from './icons.js';
import { FONT_FILE, font, type FontWeight } from './fonts.js';

/**
 * What is written on a picture. Every source fills the parts it has; the layout follows from
 * them: with a title or a text it is a plate (a museum-style card along the bottom), otherwise
 * the one-line pill in the bottom-left corner.
 */
export interface Caption {
  /** "Pillars of Creation": the picture's name, from a source that has one. */
  title?: string | null;
  /** A few sentences about the picture, cut to fit. */
  text?: string | null;
  /** Date, place and weather joined by " · ", icons as tokens (lib/images.ts photoCaption). */
  details?: string | null;
  /** Who made it and under which licence, e.g. "© NASA/ESA · CC BY-SA 4.0". */
  credit?: string | null;
}

export type CaptionLayout = 'pill' | 'plate';

const clean = (s: string | null | undefined) => s?.replace(/\s+/g, ' ').trim() || null;

/** The caption with empty parts left out, or null when nothing is left to draw. */
export function normalizeCaption(c: Caption | string | null | undefined): Caption | null {
  if (!c) return null;
  if (typeof c === 'string') return clean(c) ? { details: c.trim() } : null;
  const out: Caption = {};
  for (const k of ['title', 'text', 'credit'] as const) {
    const v = clean(c[k]);
    if (v) out[k] = v;
  }
  if (c.details?.trim()) out.details = c.details.trim();
  return Object.keys(out).length ? out : null;
}

export const captionLayout = (c: Caption): CaptionLayout => (c.title || c.text ? 'plate' : 'pill');

/** The pill's single line: details, then the credit. */
const pillLine = (c: Caption) => [c.details, c.credit].filter(Boolean).join(' · ');

type Drawn = { data: Buffer; info: { width: number; height: number } };

const escapeMarkup = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Text drawn by Pango; with `width` it wraps at word boundaries. */
function textPiece(text: string, size: number, colour: string, o: { weight?: FontWeight; width?: number } = {}): Promise<Drawn> {
  return sharp({
    text: {
      text: `<span foreground="${colour}">${escapeMarkup(text)}</span>`,
      font: font(o.weight ?? 'Semi-Bold', size),
      fontfile: FONT_FILE,
      dpi: 72,
      rgba: true,
      ...(o.width ? { width: Math.max(1, Math.floor(o.width)), wrap: 'word' as const } : {}),
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
}

/** A line of text and icons side by side, centred vertically, a third of the size apart. */
async function iconLine(line: string, size: number, colour: string, weight?: FontWeight): Promise<Drawn> {
  const pieces = splitCaption(line);
  if (pieces.length === 1 && 'text' in pieces[0]) return textPiece(pieces[0].text, size, colour, { weight });
  const drawn = await Promise.all(
    pieces.map((p) =>
      'text' in p ? textPiece(p.text, size, colour, { weight }) : sharp(iconSvg(p.icon, Math.round(size * 1.15), colour)).png().toBuffer({ resolveWithObject: true }),
    ),
  );
  const gap = Math.round(size * 0.3);
  const width = Math.max(1, drawn.reduce((sum, d) => sum + d.info.width, 0) + gap * (drawn.length - 1));
  const height = Math.max(1, ...drawn.map((d) => d.info.height));
  let left = 0;
  const layers = drawn.map((d) => {
    const layer = { input: d.data, left, top: Math.round((height - d.info.height) / 2) };
    left += d.info.width + gap;
    return layer;
  });
  return sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .png()
    .toBuffer({ resolveWithObject: true });
}

/** Cut a drawn line at `room` pixels wide. */
async function cut(l: Drawn, room: number): Promise<Drawn> {
  if (l.info.width <= room) return l;
  return sharp(l.data).extract({ left: 0, top: 0, width: Math.max(1, room), height: l.info.height }).png().toBuffer({ resolveWithObject: true });
}

/**
 * A wrapped paragraph of at most `lines` lines: when the whole text doesn't fit, the longest
 * run of words that does, followed by "…".
 */
export async function paragraph(text: string, size: number, colour: string, width: number, lines: number, weight: FontWeight = 'Regular'): Promise<Drawn> {
  const draw = (t: string) => textPiece(t, size, colour, { weight, width });
  const full = await draw(text);
  // The drawn text is cropped to its ink, so its height depends on the letters (accents,
  // descenders). Count lines by the line pitch instead: one line and two lines, drawn the same way.
  const one = (await draw('Ág')).info.height;
  const pitch = Math.max(1, (await draw('Ág\nÁg')).info.height - one);
  const fits = (d: Drawn) => 1 + Math.round((d.info.height - one) / pitch) <= lines;
  if (fits(full)) return full;
  const words = text.split(' ');
  let lo = 1;
  let hi = words.length - 1;
  let best: Drawn | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const d = await draw(`${words.slice(0, mid).join(' ').replace(/[\s,;:.–—-]+$/, '')}…`);
    if (fits(d)) {
      best = d;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best ?? draw('…');
}

/** Background and text colours for an area of the picture, when the Canvas asked for automatic ones. */
async function colours(img: Buffer, area: { left: number; top: number; width: number; height: number }, style: PillStyle, plain: boolean) {
  if (style.bg !== AUTO) return { bg: style.bg, text: style.text };
  const { channels } = await sharp(img).extract(area).removeAlpha().stats();
  return autoPill([channels[0].mean, channels[1].mean, channels[2].mean], plain);
}

const shape = (w: number, h: number, rx: number, fill: string, opacity: number) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${rx}" fill="${fill}" fill-opacity="${opacity / 100}"/></svg>`);

/**
 * Draw a caption on a picture of `w`×`h`. Solid colours dither cleanly on colour e-ink;
 * translucent ones turn into some noise. `plain`: the hub dithers to a palette, so automatic
 * colours stay white or black instead of a tint.
 */
export async function drawCaption(img: Buffer, caption: Caption | string, w: number, h: number, style: PillStyle, plain = false): Promise<Buffer> {
  const c = normalizeCaption(caption);
  if (!c) return img;
  return captionLayout(c) === 'plate' ? drawPlate(img, c, w, h, style, plain) : drawPill(img, pillLine(c), w, h, style, plain);
}

/** Rounded one-line label bottom-left: date · place · weather. */
async function drawPill(img: Buffer, line: string, w: number, h: number, style: PillStyle, plain: boolean): Promise<Buffer> {
  const margin = Math.round(Math.min(w, h) * 0.04);
  let size = Math.max(14, Math.round(Math.min(w, h) * 0.032));
  let label = await iconLine(line, size, style.text);
  // A long caption (date · city, country) must stay inside the pill: shrink the font to fit,
  // and if it is still too wide at the smallest size, cut the text at the pill's edge.
  const room = (s: number) => w - 2 * margin - 2 * Math.round(s * 0.75);
  if (label.info.width > room(size)) {
    const smaller = Math.max(10, Math.floor((size * room(size)) / label.info.width));
    if (smaller < size) {
      size = smaller;
      label = await iconLine(line, size, style.text);
    }
  }
  label = await cut(label, room(size));
  const padX = Math.round(size * 0.75);
  const padY = Math.round(size * 0.45);
  const pillW = Math.min(w - 2 * margin, label.info.width + 2 * padX);
  const pillH = label.info.height + 2 * padY;
  const top = h - margin - pillH;
  const { bg, text } = await colours(img, { left: margin, top, width: pillW, height: pillH }, style, plain);
  // In automatic colours the text is drawn again in the colour that goes with the background
  // (same size, so the pill doesn't move).
  if (text !== style.text) label = await cut(await iconLine(line, size, text), room(size));
  return sharp(img)
    .composite([
      { input: shape(pillW, pillH, pillH / 2, bg, style.opacity), left: margin, top },
      { input: label.data, left: margin + padX, top: top + padY },
    ])
    .toBuffer();
}

/**
 * A card at the bottom left, at most the width of the picture less the margins: the title, the text
 * (at most a few lines, ending in "…" when cut), then the details and the credit in smaller
 * type. What is missing is left out.
 */
async function drawPlate(img: Buffer, c: Caption, w: number, h: number, style: PillStyle, plain: boolean): Promise<Buffer> {
  const short = Math.min(w, h);
  const margin = Math.round(short * 0.04);
  const size = Math.max(14, Math.round(short * 0.03));
  const pad = Math.round(size * 0.9);
  const inner = w - 2 * margin - 2 * pad;
  // Portrait pictures have room for more lines of text than landscape ones.
  const textLines = h > w ? 5 : 3;
  const draw = async (text: string) => {
    const parts: Drawn[] = [];
    if (c.title) parts.push(await paragraph(c.title, Math.round(size * 1.3), text, inner, 2, 'Bold'));
    if (c.text) parts.push(await paragraph(c.text, size, text, inner, textLines));
    if (c.details) parts.push(await cut(await iconLine(c.details, Math.round(size * 0.85), text, 'Semi-Bold'), inner));
    if (c.credit) parts.push(await paragraph(c.credit, Math.round(size * 0.7), text, inner, 1));
    return parts;
  };
  const gap = Math.round(size * 0.45);
  const heightOf = (parts: Drawn[]) => parts.reduce((s, p) => s + p.info.height, 0) + gap * (parts.length - 1) + 2 * pad;
  let parts = await draw(style.text);
  // As wide as its widest line: a short title doesn't get a card across the whole picture.
  const plateW = Math.max(...parts.map((p) => p.info.width)) + 2 * pad;
  const plateH = Math.min(h - 2 * margin, heightOf(parts));
  const top = h - margin - plateH;
  const { bg, text } = await colours(img, { left: margin, top, width: plateW, height: plateH }, style, plain);
  if (text !== style.text) parts = await draw(text);
  const layers: OverlayOptions[] = [{ input: shape(plateW, plateH, Math.round(size * 0.6), bg, style.opacity), left: margin, top }];
  let y = top + pad;
  for (const p of parts) {
    if (y + p.info.height > top + plateH) break;
    layers.push({ input: p.data, left: margin + pad, top: y });
    y += p.info.height + gap;
  }
  return sharp(img).composite(layers).toBuffer();
}
