/** The colour of the veil behind the labels on a picture. */
export type LabelColour = 'black' | 'white' | 'auto';

/** How the labels on a picture look. Kept per Canvas, in its config. */
export interface PillStyle {
  /** The veil's colour; "auto" picks it from the picture under the label. */
  bg: LabelColour;
}

/** A black veil with white text, like a TV's ambient mode. */
export const DEFAULT_PILL: PillStyle = { bg: 'black' };

/** The background value that asks for a colour picked from the picture. */
export const AUTO = 'auto';

/** Text on a white or light veil. */
export const INK = '#1d1c1a';

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * What was saved, completed with the default. Canvases saved before the veil kept a colour
 * picker's "#rrggbb" (with a text colour and an opacity, now ignored): a dark one becomes black,
 * a light one white.
 */
export function resolvePill(saved?: { bg?: unknown } | null): PillStyle {
  const bg = saved?.bg;
  if (bg === 'black' || bg === 'white' || bg === AUTO) return { bg };
  if (typeof bg === 'string' && HEX.test(bg)) return { bg: luminance(hexRgb(bg)) < 0.18 ? 'black' : 'white' };
  return { ...DEFAULT_PILL };
}

export const isDefaultPill = (p: PillStyle) => p.bg === DEFAULT_PILL.bg;

type Rgb = [number, number, number];

const hexRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** WCAG relative luminance of an sRGB colour, 0 (black) to 1 (white). */
export function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Hue of an sRGB colour in degrees, and its saturation (HSL), 0 to 1. */
function hueSat([r, g, b]: Rgb): { h: number; s: number } {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d === 0) return { h: 0, s: 0 };
  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === rn ? ((gn - bn) / d) % 6 : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  return { h: (h * 60 + 360) % 360, s };
}

function hslRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255)) as Rgb;
}

export const rgbHex = (rgb: Rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');

/**
 * The veil's colour and the text's for the picture under the label (`mean`, its average colour).
 * Automatic: a dark veil in the picture's own hue with light text, or over a bright area (snow,
 * sand, sky) a light one with dark text. `plain` (panels the hub dithers to a palette, where a
 * tint turns into grain) keeps it to black or white.
 */
export function veilColours(style: PillStyle, mean: Rgb, plain: boolean): { veil: Rgb; text: string } {
  const light = style.bg === 'white' || (style.bg === AUTO && luminance(mean) >= 0.4);
  if (style.bg !== AUTO || plain) return light ? { veil: [255, 255, 255], text: INK } : { veil: [0, 0, 0], text: '#ffffff' };
  const { h, s } = hueSat(mean);
  // A grey area gets a neutral veil; a colourful one a tint of its hue.
  const tint = s === 0 ? 0 : Math.min(0.45, 0.1 + s * 0.6);
  return light ? { veil: hslRgb(h, tint, 0.94), text: INK } : { veil: hslRgb(h, tint, 0.12), text: '#ffffff' };
}
