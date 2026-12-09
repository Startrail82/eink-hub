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

export const reportColours = ['auto', 'yellow', 'blue', 'green', 'red', 'black'] as const;
export type ReportColour = (typeof reportColours)[number];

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
  /** The colour of the big part: by the weather, or one fixed colour. */
  colour: ReportColour;
  unit: 'c' | 'f';
}

export const DEFAULT_LOOK: ReportLook = { details: true, hours: true, hoursStep: 3, days: 3, sun: true, colour: 'auto', unit: 'c' };

/** A look from stored settings, with anything missing or odd replaced by the default. */
export function cleanLook(raw: unknown): ReportLook {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const flag = (k: keyof ReportLook, d: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d);
  const days = Number(o.days);
  return {
    details: flag('details', DEFAULT_LOOK.details),
    hours: flag('hours', DEFAULT_LOOK.hours),
    hoursStep: ([1, 2, 3, 6] as const).find((n) => n === Number(o.hoursStep)) ?? DEFAULT_LOOK.hoursStep,
    days: ([0, 1, 2, 3] as const).find((n) => n === days) ?? DEFAULT_LOOK.days,
    sun: flag('sun', DEFAULT_LOOK.sun),
    colour: (reportColours as readonly unknown[]).includes(o.colour) ? (o.colour as ReportColour) : DEFAULT_LOOK.colour,
    unit: o.unit === 'f' ? 'f' : 'c',
  };
}

/** The colours of a fixed choice; white on the dark ones, black on yellow. */
const FIXED: Record<Exclude<ReportColour, 'auto'>, Theme> = {
  yellow: { bg: '#f2c744', fg: INK, accent: '#c8452f' },
  blue: { bg: '#2f5fa8', fg: '#ffffff', accent: '#f2c744' },
  green: { bg: '#3a7d44', fg: '#ffffff', accent: '#f2c744' },
  red: { bg: '#c8452f', fg: '#ffffff', accent: '#f2c744' },
  black: { bg: '#1d1c1a', fg: '#ffffff', accent: '#f2c744' },
};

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

export interface ReportOptions {
  width: number;
  height: number;
  place: string;
  lang: Lang;
  look?: ReportLook;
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
function facts(f: WeatherForecast, lang: Lang, look: ReportLook) {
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
  const deg = (n: number | null) => (n === null ? '-' : `${Math.round(look.unit === 'f' ? (n * 9) / 5 + 32 : n)}°`);
  return { today, day, hours, date, days, dayName, showSun, deg };
}
type Facts = ReturnType<typeof facts>;

/** The wind as the unit of the temperature goes: km/h with °C, mph with °F. */
const windText = (kmh: number | null | undefined, unit: 'c' | 'f') =>
  kmh == null ? '-' : unit === 'f' ? `${Math.round(kmh * 0.621371)} mph` : `${Math.round(kmh)} km/h`;

const clock = (t: string | null | undefined) => (t ? t.slice(11, 16) : '-');

/** The big part: place and date, the sky and the temperature, the day's figures. */
function hero(f: WeatherForecast, o: ReportOptions, k: Facts, look: ReportLook, b: Box, theme: Theme): string {
  const pad = Math.round(Math.min(b.w, b.h) * 0.07);
  const out: string[] = [];
  // A long name gets a smaller type (the average letter is about 0.6 of the size wide), down to a point, then an ellipsis.
  const room = b.w - 2 * pad;
  const size = Math.max(32, Math.min(64, Math.floor(room / (Math.max(o.place.length, 1) * 0.6))));
  const maxChars = Math.floor(room / (size * 0.6));
  const place = o.place.length > maxChars ? `${o.place.slice(0, Math.max(1, maxChars - 1)).trimEnd()}\u2026` : o.place;
  out.push(text(place, b.x + pad, b.y + pad + 52, { size, weight: 800, fill: theme.fg }));
  out.push(text(k.date, b.x + pad, b.y + pad + 52 + 54, { size: 40, weight: 500, fill: theme.fg, opacity: 0.8 }));
  // The sky and the temperature side by side (a tall panel's hero), or stacked (the narrow hero beside the card).
  const stacked = b.h > b.w * 0.9;
  const temp = k.deg(f.current.temperature);
  // Two or more digits (or a minus sign) take more room than one.
  const fit = temp.length <= 2 ? 1 : temp.length === 3 ? 0.82 : 0.68;
  if (stacked) {
    const iconSize = Math.round(b.w * 0.42);
    const tempSize = Math.round(b.w * 0.3 * fit);
    out.push(icon(sky(f.current.code, f.current.isDay), b.x + (b.w - iconSize) / 2, b.y + b.h * 0.27, iconSize, theme.fg, 1.6));
    out.push(text(temp, b.x + b.w / 2, b.y + b.h * 0.27 + iconSize + tempSize * 0.95, { size: tempSize, weight: 800, anchor: 'middle', fill: theme.fg }));
  } else {
    const iconSize = Math.round(Math.min(b.w * 0.4, b.h * 0.4));
    const mid = b.y + b.h * (look.details ? 0.5 : 0.56);
    const tempSize = Math.round(Math.min(b.w * 0.3, b.h * 0.42) * fit);
    out.push(icon(sky(f.current.code, f.current.isDay), b.x + pad, mid - iconSize / 2, iconSize, theme.fg, 1.6));
    out.push(text(temp, b.x + b.w - pad, mid + tempSize * 0.36, { size: tempSize, weight: 800, anchor: 'end', fill: theme.fg }));
  }
  if (!look.details) return out.join('');
  // High and low, rain and wind: one row along the bottom, or two rows of two when the hero is narrow.
  const cells: [IconNode, string][] = [
    [ArrowUp, k.deg(k.day?.high ?? null)],
    [ArrowDown, k.deg(k.day?.low ?? null)],
    [Droplets, k.day?.rain == null ? '-' : `${Math.round(k.day.rain)}%`],
    [Wind, windText(f.current.wind, look.unit)],
  ];
  const cols = stacked ? 2 : 4;
  const step = (b.w - 2 * pad) / cols;
  const rowGap = 72;
  const rowsN = Math.ceil(cells.length / cols);
  cells.forEach(([n, label], i) => {
    const y = b.y + b.h - pad - 8 - (rowsN - 1 - Math.floor(i / cols)) * rowGap;
    const x = b.x + pad + step * (i % cols);
    out.push(icon(n, x, y - 40, 46, theme.fg, 2.4) + text(label, x + 60, y - 3, { size: 44, weight: 700, fill: theme.fg }));
  });
  return out.join('');
}

/** The blocks of the card, top to bottom: each with its height and how to draw it at (x, y, width). */
function blocks(k: Facts): { h: number; draw: (x: number, y: number, w: number) => string }[] {
  const list: { h: number; draw: (x: number, y: number, w: number) => string }[] = [];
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
    list.push({
      h: SUN_H,
      draw: (x, y, w) =>
        icon(Sunrise, x, y + 6, 56, INK, 2.2) +
        text(clock(k.day?.sunrise), x + 72, y + 48, { size: 42, weight: 700, fill: INK }) +
        icon(Sunset, x + w * 0.5, y + 6, 56, INK, 2.2) +
        text(clock(k.day?.sunset), x + w * 0.5 + 72, y + 48, { size: 42, weight: 700, fill: INK }),
    });
  }
  return list;
}

const CARD_PAD = 72;
const CARD_GAP = 30;

/** The small part: the next hours, the days after, sunrise and sunset, spread over the height it has. */
function card(list: ReturnType<typeof blocks>, b: Box): string {
  const innerW = b.w - 2 * Math.min(CARD_PAD, b.w * 0.06);
  const x = b.x + (b.w - innerW) / 2;
  const total = list.reduce((n, l) => n + l.h, 0);
  // Free height is shared evenly above, between and below the blocks, never more than a generous gap.
  const free = Math.max(0, b.h - 2 * CARD_PAD - total);
  const gap = Math.min(free / (list.length + 1), 110);
  let y = b.y + Math.max(CARD_PAD, (b.h - total - gap * (list.length - 1)) / 2);
  const out: string[] = [];
  list.forEach((l, i) => {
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
  const theme = look.colour === 'auto' ? themeFor(f.current.code, f.current.isDay) : FIXED[look.colour];
  const k = facts(f, o.lang, look);
  const list = blocks(k);
  const radius = 56;
  let heroBox: Box = { x: 0, y: 0, w: W, h: H };
  let cardBox: Box | null = null;
  if (list.length && landscape) {
    const hw = Math.round(W * 0.46);
    heroBox = { x: 0, y: 0, w: hw, h: H };
    cardBox = { x: hw, y: 0, w: W - hw, h: H };
  } else if (list.length) {
    // As tall as its blocks need, but the hero keeps at least 40% of the picture.
    const need = 2 * CARD_PAD + list.reduce((n, l) => n + l.h, 0) + CARD_GAP * (list.length - 1);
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
    hero(f, o, k, look, heroBox, theme) +
    (cardBox ? card(list, cardBox) : '') +
    `</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
