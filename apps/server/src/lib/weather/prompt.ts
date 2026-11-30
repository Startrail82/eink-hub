import type { DB } from '../../db/index.js';
import { fetchForecast, weatherConfig, type Coordinates } from './index.js';
import { snapshotAt, type WeatherForecast } from './provider.js';

/** The weather placeholders of an AI prompt. Values are English, like the rest of a prompt. */
export const WEATHER_TAGS = ['condition', 'temperature', 'daypart', 'sunrise', 'sunset'] as const;

/** Whether a prompt uses any weather placeholder, so the weather is only asked for when needed. */
export const usesWeather = (template: string) => WEATHER_TAGS.some((t) => template.includes(`{${t}}`));

/** A WMO weather code in a few words an image model understands. */
export function conditionText(code: number): string {
  if (code === 0) return 'clear sky';
  if (code === 1) return 'mostly clear sky';
  if (code === 2) return 'partly cloudy sky';
  if (code === 3) return 'overcast sky';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return code === 65 || code === 82 ? 'heavy rain' : 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return code === 75 || code === 86 ? 'heavy snow' : 'snow';
  if (code >= 95) return 'thunderstorm';
  return 'cloudy sky';
}

const minutes = (localTime: string | null) => {
  const m = localTime ? /T(\d{2}):(\d{2})/.exec(localTime) : null;
  return m ? +m[1] * 60 + +m[2] : null;
};

/**
 * The part of the day at a local time, with dawn and dusk around sunrise and sunset (45 minutes
 * either side) when the provider has them: night, dawn, morning, afternoon, dusk, evening.
 */
export function daypart(localTime: string, sunrise: string | null, sunset: string | null): string {
  const now = minutes(localTime) ?? 12 * 60;
  const rise = minutes(sunrise);
  const set = minutes(sunset);
  if (rise !== null && Math.abs(now - rise) <= 45) return 'dawn';
  if (set !== null && Math.abs(now - set) <= 45) return 'dusk';
  if (rise !== null && now < rise) return 'night';
  if (set !== null && now > set) return now < 22 * 60 ? 'evening' : 'night';
  if (now < 5 * 60) return 'night';
  if (now < 12 * 60) return 'morning';
  if (now < 18 * 60) return 'afternoon';
  return now < 22 * 60 ? 'evening' : 'night';
}

/**
 * The weather placeholders for a moment of a forecast: now, or `hours` ahead (the full hour
 * nearest to then), with the sun of that day.
 */
export function promptWeather(f: WeatherForecast, hours = 0): Record<(typeof WEATHER_TAGS)[number], string> {
  const s = snapshotAt(f, hours);
  return {
    condition: conditionText(s.code),
    temperature: `${Math.round(s.temperature)}°C`,
    daypart: daypart(s.time, s.sunrise, s.sunset),
    sunrise: s.sunrise?.slice(11, 16) ?? '',
    sunset: s.sunset?.slice(11, 16) ?? '',
  };
}

/** The weather placeholders for a place, now or `hours` ahead, from the chosen provider (cached 15 minutes). */
export async function weatherPromptVars(db: DB, place: Coordinates, hours = 0): Promise<Record<string, string>> {
  return promptWeather(await fetchForecast(place, weatherConfig(db)), hours);
}
