import sharp, { type OverlayOptions } from 'sharp';
import { AUTO, veilColours, type PillStyle } from './pill.js';
import { iconSvg, splitCaption } from './icons.js';
import { FONT_FILE, font, type FontWeight } from './fonts.js';

/**
 * What is written on a picture. Every source fills the parts it has; the layout follows from
 * them: with a title or a text it is a plate (title, text, details and credit stacked), otherwise
 * one line. Both sit in the bottom-left corner over a fading veil.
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

const OPACITY = 0.75;
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * The veil behind the text: `w`×`reach`, clear at the top, at full strength after `fade`
 * pixels (a smoothstep) and flat from there to the bottom edge.
 */
function veil(w: number, reach: number, fade: number, [r, g, b]: [number, number, number]): Buffer {
  const k = Math.min(1, fade / reach);
  const stops = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return `<stop offset="${(t * k).toFixed(4)}" stop-color="rgb(${r},${g},${b})" stop-opacity="${(OPACITY * smooth(t)).toFixed(4)}"/>`;
  }).join('');
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${reach}"><defs><linearGradient id="v" x1="0" y1="0" x2="0" y2="1">${stops}<stop offset="1" stop-color="rgb(${r},${g},${b})" stop-opacity="${OPACITY}"/></linearGradient></defs><rect width="${w}" height="${reach}" fill="url(#v)"/></svg>`,
  );
}

/**
 * Draw a caption on a picture of `w`×`h`: the text in the bottom-left corner over a veil that
 * darkens (or, in white, lightens) the bottom of the picture and fades out above it. How far up
 * it reaches follows the text: a one-line date takes a thin band, a title and text more.
 * `plain`: the hub dithers to a palette, so automatic colours stay black or white instead of a tint.
 */
export async function drawCaption(img: Buffer, caption: Caption | string, w: number, h: number, style: PillStyle, plain = false): Promise<Buffer> {
  const c = normalizeCaption(caption);
  if (!c) return img;
  const short = Math.min(w, h);
  const margin = Math.round(short * 0.04);
  const room = w - 2 * margin;
  const text = captionLayout(c) === 'plate' ? await plateText(c, w, h, room) : await pillText(pillLine(c), short, room);
  let parts = await text.draw('#ffffff');
  // Lines that would run off the top are left out (a long text on a very short picture).
  const fit = (ps: Drawn[]) => {
    const out: Drawn[] = [];
    let height = 0;
    for (const p of ps) {
      const next = height + (out.length ? text.gap : 0) + p.info.height;
      if (next > h - 2 * margin) break;
      out.push(p);
      height = next;
    }
    return { parts: out, height, width: Math.max(0, ...out.map((p) => p.info.width)) };
  };
  let block = fit(parts);
  if (!block.parts.length) return img;
  // Full strength from a little above the first line down to the edge, then a fade above it.
  const solid = Math.min(h, block.height + margin + Math.round(text.size * 0.6));
  const fade = Math.max(Math.round(block.height * 1.5), text.size * 4);
  const reach = Math.min(h, solid + fade);
  let mean: [number, number, number] = [0, 0, 0];
  if (style.bg === AUTO) {
    const { channels } = await sharp(img)
      .extract({ left: 0, top: h - solid, width: Math.min(w, block.width + 2 * margin), height: solid })
      .removeAlpha()
      .stats();
    mean = [channels[0].mean, channels[1].mean, channels[2].mean];
  }
  const colours = veilColours(style, mean, plain);
  if (colours.text !== '#ffffff') {
    parts = await text.draw(colours.text);
    block = fit(parts);
  }
  const layers: OverlayOptions[] = [{ input: veil(w, reach, Math.min(fade, reach), colours.veil), left: 0, top: h - reach }];
  let y = h - margin - block.height;
  for (const p of block.parts) {
    layers.push({ input: p.data, left: margin, top: y });
    y += p.info.height + text.gap;
  }
  return sharp(img).composite(layers).toBuffer();
}

type Text = { draw: (colour: string) => Promise<Drawn[]>; size: number; gap: number };

/** One line: date · place · weather. */
async function pillText(line: string, short: number, room: number): Promise<Text> {
  let size = Math.max(14, Math.round(short * 0.032));
  // A long caption (date · city, country) must fit across the picture: shrink the font to fit,
  // and if it is still too wide at the smallest size, cut the text at the margin.
  const first = await iconLine(line, size, '#ffffff');
  if (first.info.width > room) size = Math.max(10, Math.floor((size * room) / first.info.width));
  return { draw: async (colour) => [await cut(await iconLine(line, size, colour), room)], size, gap: 0 };
}

/**
 * The title, the text (at most a few lines, ending in "…" when cut), then the details and the
 * credit in smaller type. What is missing is left out.
 */
async function plateText(c: Caption, w: number, h: number, inner: number): Promise<Text> {
  const size = Math.max(14, Math.round(Math.min(w, h) * 0.03));
  // Portrait pictures have room for more lines of text than landscape ones.
  const textLines = h > w ? 5 : 3;
  const draw = async (colour: string) => {
    const parts: Drawn[] = [];
    if (c.title) parts.push(await paragraph(c.title, Math.round(size * 1.3), colour, inner, 2, 'Bold'));
    if (c.text) parts.push(await paragraph(c.text, size, colour, inner, textLines));
    if (c.details) parts.push(await cut(await iconLine(c.details, Math.round(size * 0.85), colour, 'Semi-Bold'), inner));
    if (c.credit) parts.push(await paragraph(c.credit, Math.round(size * 0.7), colour, inner, 1));
    return parts;
  };
  return { draw, size, gap: Math.round(size * 0.45) };
}
