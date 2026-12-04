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

const deg = (n: number | null) => (n === null ? '-' : `${Math.round(n)}°`);
const cap = (s: string, lang: Lang) => s.charAt(0).toLocaleUpperCase(locales[lang]) + s.slice(1);

export interface ReportOptions {
  width: number;
  height: number;
  place: string;
  lang: Lang;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Everything the two panels show, worked out once from the forecast. */
function facts(f: WeatherForecast, lang: Lang) {
  const today = f.current.time.slice(0, 10);
  const day = f.daily.find((d) => d.date === today) ?? f.daily[0];
  const hourNow = f.current.time.slice(0, 13);
  const from = Math.max(0, f.hourly.findIndex((h) => h.time.slice(0, 13) >= hourNow));
  // Every third hour, six of them: far enough ahead to be useful, few enough to read from across a room.
  const hours = [0, 3, 6, 9, 12, 15].map((i) => f.hourly[from + i]).filter((h): h is WeatherHour => !!h);
  const date = cap(new Intl.DateTimeFormat(locales[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${today}T12:00Z`)), lang);
  const days = f.daily.filter((d) => d.date > today).slice(0, 3);
  const dayName = (d: string, i: number) =>
    i === 0 ? tr(lang, 'weather_label_tomorrow') : cap(new Intl.DateTimeFormat(locales[lang], { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00Z`)), lang);
  return { today, day, hours, date, days, dayName };
}

const clock = (t: string | null | undefined) => (t ? t.slice(11, 16) : '-');

/** The big part: place and date, the sky and the temperature, the day's figures. */
function hero(f: WeatherForecast, o: ReportOptions, b: Box, theme: Theme): string {
  const k = facts(f, o.lang);
  const pad = Math.round(Math.min(b.w, b.h) * 0.07);
  const out: string[] = [];
  out.push(text(o.place, b.x + pad, b.y + pad + 52, { size: 64, weight: 800, fill: theme.fg }));
  out.push(text(k.date, b.x + pad, b.y + pad + 52 + 54, { size: 40, weight: 500, fill: theme.fg, opacity: 0.8 }));
  // The sky and the temperature side by side (a tall panel's hero), or stacked (the narrow hero beside the card).
  const stacked = b.h > b.w * 0.9;
  const out2: string[] = [];
  if (stacked) {
    const iconSize = Math.round(b.w * 0.42);
    const tempSize = Math.round(b.w * 0.3);
    out2.push(icon(sky(f.current.code, f.current.isDay), b.x + (b.w - iconSize) / 2, b.y + b.h * 0.27, iconSize, theme.fg, 1.6));
    out2.push(text(deg(f.current.temperature), b.x + b.w / 2, b.y + b.h * 0.27 + iconSize + tempSize * 0.95, { size: tempSize, weight: 800, anchor: 'middle', fill: theme.fg }));
  } else {
    const iconSize = Math.round(Math.min(b.w * 0.4, b.h * 0.4));
    const mid = b.y + b.h * 0.5;
    const tempSize = Math.round(Math.min(b.w * 0.3, b.h * 0.42));
    out2.push(icon(sky(f.current.code, f.current.isDay), b.x + pad, mid - iconSize / 2, iconSize, theme.fg, 1.6));
    out2.push(text(deg(f.current.temperature), b.x + b.w - pad, mid + tempSize * 0.36, { size: tempSize, weight: 800, anchor: 'end', fill: theme.fg }));
  }
  out.push(...out2);
  // High and low, rain and wind: one row along the bottom, or two rows of two when the hero is narrow.
  const cells: [IconNode, string][] = [
    [ArrowUp, deg(k.day?.high ?? null)],
    [ArrowDown, deg(k.day?.low ?? null)],
    [Droplets, k.day?.rain == null ? '-' : `${Math.round(k.day.rain)}%`],
    [Wind, f.current.wind == null ? '-' : `${Math.round(f.current.wind)}`],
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

/** The small part: the next hours, the days after, sunrise and sunset. */
function card(f: WeatherForecast, o: ReportOptions, b: Box, theme: Theme): string {
  const k = facts(f, o.lang);
  const pad = Math.round(Math.min(b.w, b.h) * 0.06);
  const out: string[] = [];
  const innerW = b.w - 2 * pad;
  // Hours: icon, then the temperature, under the time.
  const hoursH = b.h * 0.3;
  const colW = innerW / Math.max(k.hours.length, 1);
  k.hours.forEach((h, i) => {
    const cx = b.x + pad + colW * (i + 0.5);
    const top = b.y + pad;
    out.push(text(clock(h.time), cx, top + 36, { size: 34, weight: 600, anchor: 'middle', fill: INK, opacity: 0.65 }));
    out.push(icon(sky(h.code, h.isDay), cx - 34, top + 58, 68, INK, 2));
    out.push(text(deg(h.temperature), cx, top + 176, { size: 48, weight: 800, anchor: 'middle', fill: INK }));
    if (h.rain != null && h.rain >= 20) out.push(text(`${Math.round(h.rain)}%`, cx, top + 222, { size: 32, weight: 700, anchor: 'middle', fill: RAIN }));
  });
  // A rule, then one row per day.
  const ruleY = b.y + pad + Math.max(hoursH, 250);
  out.push(`<rect x="${b.x + pad}" y="${ruleY}" width="${innerW}" height="4" rx="2" fill="${INK}" fill-opacity="0.12"/>`);
  const rows = k.days.length;
  const sunH = 70;
  const listTop = ruleY + 18;
  const listH = b.y + b.h - pad - sunH - listTop;
  const rowH = rows ? Math.min(130, listH / rows) : 0;
  k.days.forEach((d, i) => {
    const cy = listTop + rowH * i + rowH / 2;
    out.push(text(k.dayName(d.date, i), b.x + pad, cy + 14, { size: 42, weight: 700, fill: INK }));
    out.push(icon(sky(d.code ?? 3, true), b.x + pad + innerW * 0.4, cy - 29, 58, INK, 2));
    if (d.rain != null && d.rain >= 20) out.push(text(`${Math.round(d.rain)}%`, b.x + pad + innerW * 0.54, cy + 12, { size: 34, weight: 700, fill: RAIN }));
    out.push(text(deg(d.low), b.x + pad + innerW * 0.8, cy + 14, { size: 42, weight: 500, anchor: 'end', fill: INK, opacity: 0.6 }));
    out.push(text(deg(d.high), b.x + pad + innerW, cy + 14, { size: 42, weight: 800, anchor: 'end', fill: INK }));
  });
  // Sun times along the bottom.
  const sy = b.y + b.h - pad - 10;
  out.push(icon(Sunrise, b.x + pad, sy - 48, 56, INK, 2.2) + text(clock(k.day?.sunrise), b.x + pad + 72, sy - 6, { size: 42, weight: 700, fill: INK }));
  out.push(icon(Sunset, b.x + pad + innerW * 0.5, sy - 48, 56, INK, 2.2) + text(clock(k.day?.sunset), b.x + pad + innerW * 0.5 + 72, sy - 6, { size: 42, weight: 700, fill: INK }));
  return out.join('');
}

/**
 * The report as a PNG of exactly `width` by `height`: a coloured hero for the weather now and a white
 * card for what follows (below it on a tall panel, beside it on a wide one).
 */
export async function renderWeatherReport(f: WeatherForecast, o: ReportOptions): Promise<Buffer> {
  const landscape = o.width > o.height;
  // Laid out on a canvas 1200 wide (tall) or 1200 high (wide); the SVG scales to the real size.
  const short = 1200;
  const long = Math.round((short * Math.max(o.width, o.height)) / Math.min(o.width, o.height));
  const W = landscape ? long : short;
  const H = landscape ? short : long;
  const theme = themeFor(f.current.code, f.current.isDay);
  const radius = 56;
  let heroBox: Box;
  let cardBox: Box;
  if (landscape) {
    const hw = Math.round(W * 0.46);
    heroBox = { x: 0, y: 0, w: hw, h: H };
    cardBox = { x: hw, y: 0, w: W - hw, h: H };
  } else {
    const hh = Math.round(H * 0.56);
    heroBox = { x: 0, y: 0, w: W, h: hh };
    cardBox = { x: 0, y: hh, w: W, h: H - hh };
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.height}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="${theme.bg}"/>` +
    (landscape
      ? `<rect x="${heroBox.w - radius}" y="0" width="${W - heroBox.w + 2 * radius}" height="${H}" rx="${radius}" fill="${PAPER}"/>`
      : `<rect x="0" y="${heroBox.h - radius}" width="${W}" height="${H - heroBox.h + 2 * radius}" rx="${radius}" fill="${PAPER}"/>`) +
    hero(f, o, heroBox, theme) +
    card(f, o, cardBox, theme) +
    `</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
