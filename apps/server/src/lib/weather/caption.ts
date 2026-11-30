import type { DB } from '../../db/index.js';
import type { WeatherLabel } from '../../db/schema.js';
import { locales, tr, type Lang } from '../../i18n.js';
import { iconToken, type CaptionIcon } from '../../imaging/icons.js';
import { fetchForecast, weatherConfig, type Coordinates } from './index.js';
import { cleanOffset, snapshotAt, type WeatherSnapshot } from './provider.js';

/**
 * The weather options of a request or a schedule. `undefined` when not given (keep what was
 * set), `null` for no weather: off, or nothing chosen to show.
 */
export function cleanWeatherLabel(v: unknown): WeatherLabel | null | undefined {
  if (v === undefined) return undefined;
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const label = { icon: o.icon === true, highLow: o.highLow === true, rain: o.rain === true, hours: cleanOffset(o.hours) };
  return label.icon || label.highLow || label.rain ? label : null;
}

const DAY_MS = 86_400_000;

/** The Lucide icon for a WMO weather code, by day or by night. */
export function skyIcon(code: number, isDay: boolean): CaptionIcon {
  if (code <= 1) return isDay ? 'sun' : 'moon';
  if (code === 2) return isDay ? 'cloud-sun' : 'cloud-moon';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'cloud-fog';
  if (code >= 51 && code <= 57) return 'cloud-drizzle';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'cloud-snow';
  if (code >= 95) return 'cloud-lightning';
  return 'cloud-rain';
}

/** "Tomorrow", or the weekday after that, for a local date that is not `today`. */
function dayName(date: string, today: string, lang: Lang): string | null {
  const days = Math.round((Date.parse(`${date}T00:00Z`) - Date.parse(`${today}T00:00Z`)) / DAY_MS);
  if (!Number.isFinite(days) || days <= 0) return null;
  if (days === 1) return tr(lang, 'weather_label_tomorrow');
  const name = new Intl.DateTimeFormat(locales[lang], { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00Z`));
  return name.charAt(0).toLocaleUpperCase(locales[lang]) + name.slice(1);
}

/**
 * The weather part of the photo label, e.g. "[cloud-rain] low 2°, high 10° · 80% rain": an icon
 * for the sky at that moment (a token that addCaption draws), then the day's figures, with "Tomorrow: " in front when the moment looked at is on
 * another day than `today` (local date at the place). Null when there is nothing to show.
 */
export function weatherCaption(s: WeatherSnapshot, label: WeatherLabel, lang: Lang, today: string): string | null {
  const parts: string[] = [];
  if (label.highLow && s.low !== null && s.high !== null) parts.push(tr(lang, 'weather_label_range', { low: Math.round(s.low), high: Math.round(s.high) }));
  if (label.rain && s.rain !== null) parts.push(tr(lang, 'weather_label_rain', { n: Math.round(s.rain) }));
  const icon = label.icon ? iconToken(skyIcon(s.code, s.isDay)) : '';
  if (!parts.length && !icon) return null;
  const weather = [icon, parts.join(' · ')].filter(Boolean).join(' ');
  const day = dayName(s.time.slice(0, 10), today, lang);
  return day ? tr(lang, 'weather_label_on', { day, weather }) : weather;
}

/** The weather part of the label for a place, from the chosen provider (cached 15 minutes). */
export async function weatherLabelText(db: DB, place: Coordinates, label: WeatherLabel, lang: Lang, now = Date.now()): Promise<string | null> {
  const forecast = await fetchForecast(place, weatherConfig(db), now);
  return weatherCaption(snapshotAt(forecast, label.hours), label, lang, forecast.current.time.slice(0, 10));
}
