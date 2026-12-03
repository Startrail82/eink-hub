import { MAX_OFFSET_HOURS, WeatherError, type WeatherDay, type WeatherForecast, type WeatherHour, type WeatherProvider } from './provider.js';
import { badAnswer, httpFailure, networkFailure } from '../errors.js';

/** One record of a One Call 4.0 answer (current, hourly or daily). */
interface OwmRecord {
  dt?: number;
  sunrise?: number;
  sunset?: number;
  /** A number for current and hourly records, min/max/day... for daily ones. */
  temp?: number | { min?: number; max?: number };
  wind_speed?: number;
  /** Chance of precipitation, 0 to 1. */
  pop?: number;
  weather?: { id?: number; icon?: string }[];
}

/** A One Call 4.0 answer: every endpoint wraps its records in `data`, with `next` for more. */
interface OwmAnswer {
  timezone_offset?: number;
  data?: OwmRecord[] | OwmRecord;
  next?: string;
}

const BASE = 'https://api.openweathermap.org/data/4.0/onecall';
const BASE_3 = 'https://api.openweathermap.org/data/3.0/onecall';

/**
 * An OpenWeatherMap condition id as a WMO code, the hub's neutral weather code
 * (https://openweathermap.org/weather-conditions).
 */
export function wmoFromOwm(id: number): number {
  if (id >= 200 && id < 300) return 95;
  if (id >= 300 && id < 400) return id === 302 || id === 312 || id === 314 ? 55 : id === 300 || id === 310 ? 51 : 53;
  if (id === 511) return 66;
  if (id >= 500 && id < 600) return id === 500 || id === 520 ? 61 : id === 501 || id === 521 || id === 531 ? 63 : 65;
  if (id >= 611 && id <= 616) return 66;
  if (id >= 600 && id < 700) return id === 600 || id === 620 ? 71 : id === 602 || id === 622 ? 75 : 73;
  if (id >= 700 && id < 800) return id === 771 || id === 781 ? 3 : 45;
  if (id === 800) return 0;
  if (id === 801) return 1;
  if (id === 802) return 2;
  return 3;
}

/** A Unix time as the local wall-clock time at the place, "YYYY-MM-DDTHH:MM". */
const localTime = (dt: number, offset: number) => new Date((dt + offset) * 1000).toISOString().slice(0, 16);

const records = (a: OwmAnswer): OwmRecord[] => (Array.isArray(a.data) ? a.data : a.data ? [a.data] : []);
const code = (r: OwmRecord) => (typeof r.weather?.[0]?.id === 'number' ? wmoFromOwm(r.weather[0].id) : null);
const kmh = (ms: number | undefined) => (typeof ms === 'number' ? Math.round(ms * 3.6 * 10) / 10 : null);
const percent = (pop: number | undefined) => (typeof pop === 'number' ? Math.round(pop * 100) : null);
/** Day or night from the icon ("01d" / "01n"); by the sun when there is no icon. */
const isDay = (r: OwmRecord) => {
  const icon = r.weather?.[0]?.icon;
  if (icon) return !icon.endsWith('n');
  return r.dt !== undefined && r.sunrise !== undefined && r.sunset !== undefined ? r.dt >= r.sunrise && r.dt < r.sunset : true;
};

/** OpenWeatherMap's current, hourly and daily answers as the neutral forecast. */
export function forecastFromOwm(current: OwmAnswer, hourly: OwmAnswer[], daily: OwmAnswer): WeatherForecast {
  const offset = current.timezone_offset ?? hourly[0]?.timezone_offset ?? daily.timezone_offset ?? 0;
  const now = records(current)[0];
  const nowCode = now && code(now);
  if (!now || now.dt === undefined || typeof now.temp !== 'number' || nowCode === null) throw new WeatherError('OpenWeatherMap returned no current weather', badAnswer('OpenWeatherMap'));
  const hours: WeatherHour[] = [];
  const seen = new Set<string>();
  for (const r of hourly.flatMap(records)) {
    const c = code(r);
    if (r.dt === undefined || typeof r.temp !== 'number' || c === null) continue;
    // Whole hours only, each once (pages can overlap).
    const time = localTime(r.dt, offset);
    if (!time.endsWith(':00') || seen.has(time)) continue;
    seen.add(time);
    hours.push({ time, code: c, temperature: r.temp, wind: kmh(r.wind_speed), isDay: isDay(r), rain: percent(r.pop) });
  }
  const days: WeatherDay[] = records(daily)
    .filter((r) => r.dt !== undefined)
    .map((r) => {
      const t = typeof r.temp === 'object' ? r.temp : undefined;
      return {
        date: localTime(r.dt!, offset).slice(0, 10),
        code: code(r),
        high: t?.max ?? null,
        low: t?.min ?? null,
        rain: percent(r.pop),
        sunrise: r.sunrise ? localTime(r.sunrise, offset) : null,
        sunset: r.sunset ? localTime(r.sunset, offset) : null,
      };
    });
  return {
    current: { time: localTime(now.dt, offset), code: nowCode, temperature: now.temp, wind: kmh(now.wind_speed), isDay: isDay(now) },
    hourly: hours,
    daily: days,
  };
}

/** Pages of the hourly timeline to read at most: 20 hours each, enough for MAX_OFFSET_HOURS ahead. */
const MAX_HOUR_PAGES = 4;

/** A One Call 3.0 answer: everything in one call. */
interface Owm3Answer {
  timezone_offset?: number;
  current?: OwmRecord;
  hourly?: OwmRecord[];
  daily?: OwmRecord[];
}

/** One Call 3.0's single answer as the neutral forecast (same records as 4.0, other wrapping). */
export function forecastFromOwm3(a: Owm3Answer): WeatherForecast {
  const tz = { timezone_offset: a.timezone_offset ?? 0 };
  return forecastFromOwm({ ...tz, data: a.current ? [a.current] : [] }, [{ ...tz, data: a.hourly ?? [] }], { ...tz, data: a.daily ?? [] });
}

/**
 * An answer OpenWeatherMap refused, with its status (so the caller can try the other version)
 * and its own reason, e.g. "Invalid API key" (it never repeats the key).
 */
class OwmStatus extends WeatherError {
  constructor(
    readonly status: number,
    readonly reason = '',
  ) {
    const why = reason ? ` (OpenWeatherMap: "${reason}")` : '';
    super(
      status === 401
        ? `OpenWeatherMap refused the key: it needs the One Call API subscription${why}`
        : status === 429
          ? `OpenWeatherMap: the daily call limit of this key is used up${why}`
          : `OpenWeatherMap answered ${status}${why}`,
      status === 401 ? { key: 'owm_onecall_refused' } : status === 429 ? { key: 'service_limit', vars: { service: 'OpenWeatherMap' } } : httpFailure('OpenWeatherMap', status),
    );
  }
}

/** The "message" of an error answer, shortened, with anything like a key taken out. */
async function reasonOf(res: Response, apiKey: string): Promise<string> {
  try {
    const body = JSON.parse((await res.text()).slice(0, 2000)) as { message?: unknown };
    if (typeof body.message !== 'string') return '';
    return (apiKey ? body.message.split(apiKey).join('…') : body.message).replace(/\s+/g, ' ').trim().slice(0, 400);
  } catch {
    return '';
  }
}

type Version = '4.0' | '3.0';
/** The One Call version that last worked for a key, so a 3.0-only key does not cost a refused 4.0 call each time. */
const versionFor = new Map<string, Version>();

export function forgetOwmVersions() {
  versionFor.clear();
}

/**
 * OpenWeatherMap's One Call API, with a key that has the "One Call API" subscription (1,000 calls
 * a day free). It tries One Call 4.0 (https://openweathermap.org/api/one-call-4): about five
 * calls a forecast (now, the days, three pages of hours). When the key is refused there, One Call
 * 3.0 (https://openweathermap.org/api/one-call-3), one call with everything, and it keeps to the
 * version that worked. The hub keeps a forecast 15 minutes per place.
 */
export const openWeatherMap: WeatherProvider = {
  id: 'openweathermap',
  name: 'OpenWeatherMap',
  key: 'required',
  async fetch({ latitude, longitude, apiKey }) {
    const get = async <T>(url: URL): Promise<T> => {
      // Pagination links come back whole; make sure they carry the key and the units anyway.
      url.searchParams.set('appid', apiKey);
      url.searchParams.set('units', 'metric');
      if (!url.searchParams.has('lat')) {
        url.searchParams.set('lat', String(latitude));
        url.searchParams.set('lon', String(longitude));
      }
      let res: Response;
      try {
        res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'eink-hub' }, signal: AbortSignal.timeout(15_000) });
      } catch (err) {
        // Never the URL in a message: it holds the key.
        throw new WeatherError(`OpenWeatherMap: ${(err as Error).name === 'TimeoutError' ? 'no answer in time' : ((err as Error).cause as Error | undefined)?.message ?? (err as Error).message}`, networkFailure('OpenWeatherMap', err));
      }
      if (!res.ok) throw new OwmStatus(res.status, await reasonOf(res, apiKey));
      const text = await res.text();
      if (text.length > 500_000) throw new WeatherError('OpenWeatherMap: the answer is too large', badAnswer('OpenWeatherMap'));
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new WeatherError('OpenWeatherMap returned something that is not a forecast', badAnswer('OpenWeatherMap'));
      }
    };

    const v4 = async () => {
      const endpoint = (path: string) => new URL(`${BASE}/${path}`);
      const [current, daily, firstHours] = await Promise.all([get<OwmAnswer>(endpoint('current')), get<OwmAnswer>(endpoint('timeline/1day')), get<OwmAnswer>(endpoint('timeline/1h'))]);
      const hourly = [firstHours];
      // MAX_OFFSET_HOURS ahead of the current hour, plus the hour itself.
      while (hourly.flatMap(records).length <= MAX_OFFSET_HOURS + 1 && hourly.length < MAX_HOUR_PAGES) {
        const next = hourly[hourly.length - 1].next;
        if (!next) break;
        let url: URL;
        try {
          url = new URL(next);
        } catch {
          break;
        }
        if (url.host !== 'api.openweathermap.org') break;
        hourly.push(await get<OwmAnswer>(url));
      }
      return forecastFromOwm(current, hourly, daily);
    };
    const v3 = async () => {
      const url = new URL(BASE_3);
      url.searchParams.set('exclude', 'minutely,alerts');
      return forecastFromOwm3(await get<Owm3Answer>(url));
    };

    const order: Version[] = versionFor.get(apiKey) === '3.0' ? ['3.0', '4.0'] : ['4.0', '3.0'];
    let refused: OwmStatus | undefined;
    for (const version of order) {
      try {
        const forecast = await (version === '4.0' ? v4() : v3());
        versionFor.set(apiKey, version);
        return forecast;
      } catch (err) {
        // Refused or unknown for this key: try the other version. Anything else is the answer.
        if (!(err instanceof OwmStatus) || ![401, 403, 404].includes(err.status)) throw err;
        refused = err;
      }
    }
    // The reason of the last version asked (3.0 for a new key) tells most.
    const why = refused!.reason ? ` (OpenWeatherMap: "${refused!.reason}")` : '';
    throw refused!.status === 401 ? new WeatherError(`OpenWeatherMap refused the key for One Call 4.0 and 3.0: check that it has the One Call API subscription${why}`, { key: 'owm_onecall_refused' }) : refused!;
  },
};
