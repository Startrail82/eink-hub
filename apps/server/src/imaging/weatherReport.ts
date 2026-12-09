import sharp from 'sharp';
import { ArrowDown, ArrowUp, Droplets, Sunrise, Sunset, Wind, type IconNode } from 'lucide';
import { locales, tr, type Lang } from '../i18n.js';
import { captionIcons } from './icons.js';
import { skyIcon } from '../lib/weather/caption.js';
import type { WeatherForecast, WeatherHour } from '../lib/weather/provider.js';

/**
 * A picture of the forecast: the weather now in big flat colour, the next hours and the days after.
 * Flat blocks, thick strokes and no gradients, so it stays crisp on a colour e-ink panel (the hub
 * dithers to the panel's own colours afterwards). No condition words: the icon says it, and the
 * dates come from Intl, so nothing here needs a translation but "Tomorrow".
 */

const INK = '#1d1c1a';
const PAPER = '#ffffff';
/** Rain chances sit on the white card, so they get a colour that reads on white whatever the hero is. */
const RAIN = '#2f5fa8';

interface Theme {
  /** Hero background, the text on it, and the accent of the hours row. */
  bg: string;
  fg: string;
  accent: string;
}

/** A colour as the colour pickers give it: `#rrggbb`. */
const HEX = /^#[0-9a-f]{6}$/i;

/** The named colours of the first version of this setting, kept so reports saved with them still read. */
const NAMED: Record<string, string> = { yellow: '#f2c744', blue: '#2f5fa8', green: '#3a7d44', red: '#c8452f', black: '#1d1c1a' };

/** What a report shows and how it looks; set per collection. */
export interface ReportLook {
  /** The row with the day's high and low, the chance of rain and the wind. */
  details: boolean;
  /** The next hours, `hoursStep` apart. */
  hours: boolean;
  hoursStep: 1 | 2 | 3 | 6;
  /** How many of the days after today. */
  days: 0 | 1 | 2 | 3;
  /** Sunrise and sunset. */
  sun: boolean;
  /** The background of the big part: `auto` follows the weather, else a `#rrggbb` of your own. */
  colour: string;
  /** The text on it with a colour of your own; `null` picks black or white, whichever reads best. */
  text: string | null;
}

export const DEFAULT_LOOK: ReportLook = { details: true, hours: true, hoursStep: 3, days: 3, sun: true, colour: 'auto', text: null };

const hexOf = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const named = NAMED[v];
  if (named) return named;
  return HEX.test(v) ? v.toLowerCase() : null;
};

/** A look from stored settings, with anything missing or odd replaced by the default. */
export function cleanLook(raw: unknown): ReportLook {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const flag = (k: keyof ReportLook, d: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d);
  const days = Number(o.days);
  const colour = o.colour === 'auto' ? 'auto' : (hexOf(o.colour) ?? DEFAULT_LOOK.colour);
  return {
    details: flag('details', DEFAULT_LOOK.details),
    hours: flag('hours', DEFAULT_LOOK.hours),
    hoursStep: ([1, 2, 3, 6] as const).find((n) => n === Number(o.hoursStep)) ?? DEFAULT_LOOK.hoursStep,
    days: ([0, 1, 2, 3] as const).find((n) => n === days) ?? DEFAULT_LOOK.days,
    sun: flag('sun', DEFAULT_LOOK.sun),
    colour,
    text: colour === 'auto' ? null : hexOf(o.text),
  };
}

/** Relative luminance (WCAG) of a `#rrggbb`. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}

/** The theme of a colour of your own: your text colour, else black or white, whichever has more contrast. */
export function themeOf(bg: string, text: string | null): Theme {
  const light = luminance(bg) > 0.179;
  return { bg, fg: text ?? (light ? INK : '#ffffff'), accent: light ? '#c8452f' : '#f2c744' };
}

/** The look of the hero by sky: sun is yellow, rain is blue, night is black, cloud and snow are white. */
export function themeFor(code: number, isDay: boolean): Theme {
  if (!isDay) return { bg: '#16213a', fg: '#ffffff', accent: '#f2c744' };
  if (code <= 1) return { bg: '#f2c744', fg: INK, accent: '#c8452f' };
  if (code === 2) return { bg: '#f2c744', fg: INK, accent: '#2f5fa8' };
  if (code >= 51 && code <= 67) return { bg: '#2f5fa8', fg: '#ffffff', accent: '#f2c744' };
  if (code >= 80 && code <= 82) return { bg: '#2f5fa8', fg: '#ffffff', accent: '#f2c744' };
  if (code >= 95) return { bg: '#2f5fa8', fg: '#ffffff', accent: '#f2c744' };
  return { bg: '#e9e6df', fg: INK, accent: '#2f5fa8' };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (v: unknown) => esc(String(v));

/** A Lucide icon placed in the picture: `size` px square at (x, y), stroked in `colour`. */
function icon(node: IconNode, x: number, y: number, size: number, colour: string, stroke = 2.2): string {
  const body = node.map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${attr(v)}"`).join(' ')}/>`).join('');
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${colour}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
}

const sky = (code: number, isDay: boolean) => captionIcons[skyIcon(code, isDay)];

interface TextOpts {
  size: number;
  weight?: number;
  anchor?: 'start' | 'middle' | 'end';
  fill: string;
  opacity?: number;
}
const text = (s: string, x: number, y: number, o: TextOpts) =>
  `<text x="${x}" y="${y}" font-family="Inter, 'Noto Sans CJK SC', sans-serif" font-size="${o.size}" font-weight="${o.weight ?? 600}" text-anchor="${o.anchor ?? 'start'}" fill="${o.fill}"${o.opacity ? ` fill-opacity="${o.opacity}"` : ''}>${esc(s)}</text>`;

const cap = (s: string, lang: Lang) => s.charAt(0).toLocaleUpperCase(locales[lang]) + s.slice(1);

/** Temperature unit: the hub's, the same for every report. */
export type Unit = 'c' | 'f';

export interface ReportOptions {
  width: number;
  height: number;
  place: string;
  lang: Lang;
  look?: ReportLook;
  /** The hub's unit (Settings > Weather): °C with km/h, °F with mph. */
  unit?: Unit;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const HOURS_H = 250;
const DAY_H = 110;
const SUN_H = 70;

/** Everything the two panels show, worked out once from the forecast. */
function facts(f: WeatherForecast, lang: Lang, look: ReportLook, unit: Unit) {
  const today = f.current.time.slice(0, 10);
  const day = f.daily.find((d) => d.date === today) ?? f.daily[0];
  const hourNow = f.current.time.slice(0, 13);
  // No hour at or after now (a stale forecast): no row, rather than hours that are already past.
  const from = f.hourly.findIndex((h) => h.time.slice(0, 13) >= hourNow);
  // Six columns: far enough ahead to be useful, few enough to read from across a room.
  const hours = look.hours && from >= 0 ? [0, 1, 2, 3, 4, 5].map((i) => f.hourly[from + i * look.hoursStep]).filter((h): h is WeatherHour => !!h) : [];
  const date = cap(new Intl.DateTimeFormat(locales[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${today}T12:00Z`)), lang);
  const days = f.daily.filter((d) => d.date > today).slice(0, look.days);
  const dayName = (d: string, i: number) =>
    i === 0 ? tr(lang, 'weather_label_tomorrow') : cap(new Intl.DateTimeFormat(locales[lang], { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00Z`)), lang);
  const showSun = look.sun && !!(day?.sunrise || day?.sunset);
  const deg = (n: number | null) => (n === null ? '-' : `${Math.round(unit === 'f' ? (n * 9) / 5 + 32 : n)}°`);
  return { today, day, hours, date, days, dayName, showSun, deg, unit };
}
type Facts = ReturnType<typeof facts>;

/** The wind as the unit of the temperature goes: km/h with °C, mph with °F. */
const windText = (kmh: number | null | undefined, unit: Unit) =>
  kmh == null ? '-' : unit === 'f' ? `${Math.round(kmh * 0.621371)} mph` : `${Math.round(kmh)} km/h`;

/** Room the row of figures takes above the card, with clear space under it before the white part. */
const DETAILS_GAP = 56;

/** About how wide a temperature is drawn: digits are near 0.58 of the size, the degree sign and minus less. */
const textWidth = (s: string, size: number) => [...s].reduce((n, ch) => n + size * (ch === '°' ? 0.4 : ch === '-' ? 0.45 : 0.58), 0);

const clock = (t: string | null | undefined) => (t ? t.slice(11, 16) : '-');

/** The big part: place and date, the sky and the temperature, the day's figures. */
function hero(f: WeatherForecast, o: ReportOptions, k: Facts, look: ReportLook, b: Box, theme: Theme, covered = 0): string {
  const pad = Math.round(Math.min(b.w, b.h) * 0.07);
  const out: string[] = [];
  // A long name gets a smaller type (the average letter is about 0.6 of the size wide), down to a point, then an ellipsis.
  const room = b.w - 2 * pad;
  const size = Math.max(32, Math.min(64, Math.floor(room / (Math.max(o.place.length, 1) * 0.6))));
  const maxChars = Math.floor(room / (size * 0.6));
  const place = o.place.length > maxChars ? `${o.place.slice(0, Math.max(1, maxChars - 1)).trimEnd()}\u2026` : o.place;
  out.push(text(place, b.x + pad, b.y + pad + 52, { size, weight: 800, fill: theme.fg }));
  out.push(text(k.date, b.x + pad, b.y + pad + 52 + 54, { size: 40, weight: 500, fill: theme.fg, opacity: 0.8 }));
  // The sky and the temperature side by side, close together and centred, between the date and the row of
  // figures (or the card). The figures take one row on a wide hero, two rows of two on a narrow one.
  // A narrow hero (beside the card on a wide panel) takes the figures in two rows of two, whatever its height.
  const narrow = b.w < 900;
  const temp = k.deg(f.current.temperature);
  // Two or more digits (or a minus sign) take more room than one.
  const fit = temp.length <= 2 ? 1 : temp.length === 3 ? 0.82 : 0.68;
  const detailRows = narrow ? 2 : 1;
  const figures = covered ? covered + DETAILS_GAP : pad + 8;
  const top = b.y + pad + 130;
  const bottom = b.y + b.h - (look.details ? figures + (detailRows - 1) * 72 + 70 : covered + pad);
  const mid = (top + bottom) / 2;
  const height = bottom - top;
  // A narrow hero (beside the card) has height to spare but little width: there the pair fills the width.
  const gap = Math.round(b.w * (narrow ? 0.07 : 0.09));
  const iconSize = Math.round(Math.min(b.w * 0.34, height * 0.85));
  // The temperature as big as fits beside the icon, up to its usual size.
  const tempSize = Math.round(Math.min(b.w * (narrow ? 0.42 : 0.3) * fit, height * 0.95 * fit, (b.w - 2 * pad - iconSize - gap) / (textWidth(temp, 1) || 1)));
  const group = iconSize + gap + textWidth(temp, tempSize);
  const gx = b.x + (b.w - group) / 2;
  out.push(icon(sky(f.current.code, f.current.isDay), gx, mid - iconSize / 2, iconSize, theme.fg, 1.6));
  out.push(text(temp, gx + iconSize + gap, mid + tempSize * 0.36, { size: tempSize, weight: 800, fill: theme.fg }));
  if (!look.details) return out.join('');
  // High and low, rain and wind: one row along the bottom, or two rows of two when the hero is narrow.
  const cells: [IconNode, string][] = [
    [ArrowUp, k.deg(k.day?.high ?? null)],
    [ArrowDown, k.deg(k.day?.low ?? null)],
    [Droplets, k.day?.rain == null ? '-' : `${Math.round(k.day.rain)}%`],
    [Wind, windText(f.current.wind, k.unit)],
  ];
  const cols = narrow ? 2 : 4;
  const step = (b.w - 2 * pad) / cols;
  const rowGap = 72;
  const rowsN = Math.ceil(cells.length / cols);
  cells.forEach(([n, label], i) => {
    const y = b.y + b.h - figures - (rowsN - 1 - Math.floor(i / cols)) * rowGap;
    const x = b.x + pad + step * (i % cols);
    out.push(icon(n, x, y - 40, 46, theme.fg, 2.4) + text(label, x + 60, y - 3, { size: 44, weight: 700, fill: theme.fg }));
  });
  return out.join('');
}

/** The blocks of the card, top to bottom: each with its height and how to draw it at (x, y, width). */
type Block = { h: number; draw: (x: number, y: number, w: number) => string; /** Extra room above it, on top of the gap. */ space?: number };
function blocks(k: Facts): Block[] {
  const list: Block[] = [];
  if (k.hours.length) {
    list.push({
      h: HOURS_H,
      draw: (x, y, w) => {
        const colW = w / k.hours.length;
        return k.hours
          .map((h, i) => {
            const cx = x + colW * (i + 0.5);
            return (
              text(clock(h.time), cx, y + 36, { size: 34, weight: 600, anchor: 'middle', fill: INK, opacity: 0.65 }) +
              icon(sky(h.code, h.isDay), cx - 34, y + 58, 68, INK, 2) +
              text(k.deg(h.temperature), cx, y + 176, { size: 48, weight: 800, anchor: 'middle', fill: INK }) +
              (h.rain != null && h.rain >= 20 ? text(`${Math.round(h.rain)}%`, cx, y + 222, { size: 32, weight: 700, anchor: 'middle', fill: RAIN }) : '')
            );
          })
          .join('');
      },
    });
  }
  if (k.days.length) {
    list.push({
      h: DAY_H * k.days.length,
      draw: (x, y, w) =>
        k.days
          .map((d, i) => {
            const cy = y + DAY_H * i + DAY_H / 2;
            return (
              text(k.dayName(d.date, i), x, cy + 14, { size: 42, weight: 700, fill: INK }) +
              icon(sky(d.code ?? 3, true), x + w * 0.4, cy - 29, 58, INK, 2) +
              (d.rain != null && d.rain >= 20 ? text(`${Math.round(d.rain)}%`, x + w * 0.54, cy + 12, { size: 34, weight: 700, fill: RAIN }) : '') +
              text(k.deg(d.low), x + w * 0.8, cy + 14, { size: 42, weight: 500, anchor: 'end', fill: INK, opacity: 0.6 }) +
              text(k.deg(d.high), x + w, cy + 14, { size: 42, weight: 800, anchor: 'end', fill: INK })
            );
          })
          .join(''),
    });
  }
  if (k.showSun) {
    // Each one centred in its half of the card: the icon, then the time.
    const item = (n: IconNode, t: string, cx: number, y: number) => {
      const w = 56 + 16 + textWidth(t, 42);
      return icon(n, cx - w / 2, y + 6, 56, INK, 2.2) + text(t, cx - w / 2 + 72, y + 48, { size: 42, weight: 700, fill: INK });
    };
    list.push({
      h: SUN_H,
      space: SUN_SPACE,
      draw: (x, y, w) => item(Sunrise, clock(k.day?.sunrise), x + w * 0.25, y) + item(Sunset, clock(k.day?.sunset), x + w * 0.75, y),
    });
  }
  return list;
}

const CARD_PAD = 72;
/** Room from the card's top edge (its rounded part included) to the first block, on a tall panel. */
const CARD_TOP = 64;
const SUN_SPACE = 40;
const CARD_GAP = 30;

/** The small part: the next hours, the days after, sunrise and sunset, spread over the height it has. */
function card(list: Block[], b: Box, below: boolean): string {
  const innerW = b.w - 2 * Math.min(CARD_PAD, b.w * 0.06);
  const x = b.x + (b.w - innerW) / 2;
  const total = list.reduce((n, l) => n + l.h + (l.space ?? 0), 0);
  // Below the hero: from just under the rounded top edge, the free height between the blocks and the rest at the bottom.
  // Beside it: centred, as there is no edge above to start from.
  const top = below ? CARD_TOP - 56 : CARD_PAD;
  const free = Math.max(0, b.h - top - CARD_PAD - total);
  const gap = Math.min(free / Math.max(1, below ? list.length - 1 : list.length + 1), below ? 80 : 110);
  let y = b.y + (below ? top : Math.max(CARD_PAD, (b.h - total - gap * (list.length - 1)) / 2));
  const out: string[] = [];
  list.forEach((l, i) => {
    y += l.space ?? 0;
    out.push(l.draw(x, y, innerW));
    y += l.h;
    if (i < list.length - 1) {
      out.push(`<rect x="${x}" y="${y + gap / 2 - 2}" width="${innerW}" height="4" rx="2" fill="${INK}" fill-opacity="0.12"/>`);
      y += gap;
    }
  });
  return out.join('');
}

/**
 * The report as a PNG of exactly `width` by `height`: a coloured hero for the weather now and a white
 * card for what follows (below it on a tall panel, beside it on a wide one). With nothing chosen for
 * the card, the hero fills the picture.
 */
export async function renderWeatherReport(f: WeatherForecast, o: ReportOptions): Promise<Buffer> {
  const look = o.look ?? DEFAULT_LOOK;
  const landscape = o.width > o.height;
  // Laid out on a canvas 1200 wide (tall) or 1200 high (wide); the SVG scales to the real size.
  const short = 1200;
  const long = Math.round((short * Math.max(o.width, o.height)) / Math.min(o.width, o.height));
  const W = landscape ? long : short;
  const H = landscape ? short : long;
  const theme = look.colour === 'auto' ? themeFor(f.current.code, f.current.isDay) : themeOf(look.colour, look.text);
  const k = facts(f, o.lang, look, o.unit ?? 'c');
  const list = blocks(k);
  const radius = 56;
  let heroBox: Box = { x: 0, y: 0, w: W, h: H };
  let cardBox: Box | null = null;
  if (list.length && landscape) {
    // The hero takes a little over half, so the sky and the temperature beside each other stay big.
    const hw = Math.round(W * 0.52);
    heroBox = { x: 0, y: 0, w: hw, h: H };
    cardBox = { x: hw, y: 0, w: W - hw, h: H };
  } else if (list.length) {
    // As tall as its blocks need, but the hero keeps at least 40% of the picture.
    const need = CARD_TOP - 56 + CARD_PAD + list.reduce((n, l) => n + l.h + (l.space ?? 0), 0) + CARD_GAP * (list.length - 1);
    const ch = Math.round(Math.min(Math.max(need, H * 0.3), H * 0.6));
    heroBox = { x: 0, y: 0, w: W, h: H - ch };
    cardBox = { x: 0, y: H - ch, w: W, h: ch };
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.height}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="${theme.bg}"/>` +
    (cardBox
      // Rounded where the card meets the hero; the other corners lie outside the picture.
      ? landscape
        ? `<rect x="${cardBox.x - radius}" y="0" width="${cardBox.w + 2 * radius}" height="${H}" rx="${radius}" fill="${PAPER}"/>`
        : `<rect x="0" y="${cardBox.y - radius}" width="${W}" height="${cardBox.h + 2 * radius}" rx="${radius}" fill="${PAPER}"/>`
      : '') +
    // The card's rounded edge lies over the hero: below it on a tall panel, beside it on a wide one.
    hero(f, o, k, look, cardBox && landscape ? { ...heroBox, w: heroBox.w - radius } : heroBox, theme, cardBox && !landscape ? radius : 0) +
    (cardBox ? card(list, cardBox, !landscape) : '') +
    `</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
