import { afterEach, describe, expect, it, vi } from 'vitest';
import { snapshotAt } from '../src/lib/weather/provider.js';
import { forecastFromOwm, forecastFromOwm3, forgetOwmVersions, openWeatherMap, wmoFromOwm } from '../src/lib/weather/openweathermap.js';

afterEach(() => {
  vi.unstubAllGlobals();
  forgetOwmVersions();
});

// 23 November 2026, 06:00 UTC = 07:00 in Brussels (UTC+1).
const T0 = Date.UTC(2026, 10, 23, 6) / 1000;
const OFFSET = 3600;
const H = 3600;

const hourRecord = (i: number) => ({
  dt: T0 + i * H,
  temp: 5 + i / 10,
  wind_speed: 10,
  pop: i === 4 ? 0.8 : 0.1,
  weather: [{ id: i === 4 ? 501 : 803, icon: (i + 7) % 24 >= 8 && (i + 7) % 24 < 17 ? '04d' : '04n' }],
});
/** The hourly timeline in pages of 20, linked by `next` like the real API. */
const hourPage = (page: number) => ({
  timezone_offset: OFFSET,
  data: Array.from({ length: 20 }, (_, k) => hourRecord(page * 20 + k)),
  ...(page < 3 ? { next: `https://api.openweathermap.org/data/4.0/onecall/timeline/1h?lat=51.16&lon=4.49&start=${T0 + (page + 1) * 20 * H}` } : {}),
});
const current = { timezone_offset: OFFSET, data: [{ dt: T0 + 600, temp: 4.6, wind_speed: 5, sunrise: T0 + 3600, sunset: T0 + 9.75 * H, weather: [{ id: 800, icon: '01n' }] }] };
const daily = {
  timezone_offset: OFFSET,
  data: [0, 1, 2].map((d) => ({
    dt: T0 + 5 * H + d * 24 * H, // local noon
    sunrise: T0 + H + 2 * 60 + d * 24 * H,
    sunset: T0 + 9.75 * H + d * 24 * H,
    temp: { min: [2.1, 1.1, 0.1][d], max: [9.6, 8.6, 7.6][d], day: 8 },
    pop: [0.8, 0.2, 0][d],
    weather: [{ id: [500, 601, 800][d], icon: '10d' }],
  })),
};

describe('OpenWeatherMap', () => {
  it('turns its condition ids into WMO codes', () => {
    expect([211, 300, 302, 500, 501, 502, 511, 600, 601, 602, 611, 701, 741, 800, 801, 802, 803, 804].map(wmoFromOwm)).toEqual([
      95, 51, 55, 61, 63, 65, 66, 71, 73, 75, 66, 45, 45, 0, 1, 2, 3, 3,
    ]);
  });

  it('turns its answers into the neutral forecast, in local time at the place', () => {
    const f = forecastFromOwm(current, [hourPage(0), hourPage(1), hourPage(2)], daily);
    expect(f.current).toEqual({ time: '2026-11-23T07:10', code: 0, temperature: 4.6, wind: 18, isDay: false });
    expect(f.hourly).toHaveLength(60);
    expect(f.hourly[4]).toEqual({ time: '2026-11-23T11:00', code: 63, temperature: 5.4, wind: 36, isDay: true, rain: 80 });
    expect(f.daily[1]).toEqual({ date: '2026-11-24', code: 73, high: 8.6, low: 1.1, rain: 20, sunrise: '2026-11-24T08:02', sunset: '2026-11-24T16:45' });
    // The hub can look 47 hours ahead with it, past midnight.
    expect(snapshotAt(f, 47)).toMatchObject({ time: '2026-11-25T06:00', high: 7.6, low: 0.1 });
  });

  it('refuses an answer without current weather', () => {
    expect(() => forecastFromOwm({ data: [] }, [], daily)).toThrow('no current weather');
  });

  it('asks the three timelines with the key in metric units, following the pages of hours', async () => {
    const asked: URL[] = [];
    vi.stubGlobal('fetch', async (url: URL) => {
      asked.push(url);
      const body = url.pathname.endsWith('/current') ? current : url.pathname.endsWith('/1day') ? daily : hourPage(url.searchParams.has('start') ? (Number(url.searchParams.get('start')) - T0) / (20 * H) : 0);
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    });
    const f = await openWeatherMap.fetch({ latitude: 51.16, longitude: 4.49, apiKey: 'secret' });
    expect(f.hourly.length).toBeGreaterThan(48);
    // current, the days, and three pages of hours.
    expect(asked).toHaveLength(5);
    for (const u of asked) {
      expect(u.host).toBe('api.openweathermap.org');
      expect(u.pathname.startsWith('/data/4.0/onecall/')).toBe(true);
      expect(u.searchParams.get('appid')).toBe('secret');
      expect(u.searchParams.get('units')).toBe('metric');
      expect(u.searchParams.get('lat')).toBe('51.16');
    }
  });

  it('falls back to One Call 3.0 when the key is refused for 4.0, and keeps to it', async () => {
    // One Call 3.0: the same records in one answer.
    const v3 = {
      timezone_offset: OFFSET,
      current: current.data[0],
      hourly: Array.from({ length: 48 }, (_, i) => hourRecord(i)),
      daily: daily.data,
    };
    const f3 = forecastFromOwm3(v3);
    expect(f3.current.time).toBe('2026-11-23T07:10');
    expect(f3.hourly[4]).toMatchObject({ time: '2026-11-23T11:00', code: 63, rain: 80 });
    expect(f3.daily[2]).toMatchObject({ date: '2026-11-25', high: 7.6 });

    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: URL) => {
      asked.push(url.pathname);
      if (url.pathname.startsWith('/data/4.0/')) return { ok: false, status: 401, text: async () => '{"cod":401}' };
      expect(url.searchParams.get('exclude')).toBe('minutely,alerts');
      expect(url.searchParams.get('appid')).toBe('k3');
      return { ok: true, status: 200, text: async () => JSON.stringify(v3) };
    });
    expect((await openWeatherMap.fetch({ latitude: 51.16, longitude: 4.49, apiKey: 'k3' })).hourly).toHaveLength(48);
    expect(asked.filter((p) => p === '/data/3.0/onecall')).toHaveLength(1);
    asked.length = 0;
    await openWeatherMap.fetch({ latitude: 51.16, longitude: 4.49, apiKey: 'k3' });
    expect(asked).toEqual(['/data/3.0/onecall']);
  });

  it('does not try 3.0 when 4.0 fails for another reason', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: URL) => (asked.push(url.pathname), { ok: false, status: 429, text: async () => '' }));
    await expect(openWeatherMap.fetch({ latitude: 1, longitude: 1, apiKey: 'k' })).rejects.toThrow('daily call limit');
    expect(asked.some((p) => p.startsWith('/data/3.0/'))).toBe(false);
  });

  it("passes on OpenWeatherMap's own reason, never the key", async () => {
    vi.stubGlobal('fetch', async (url: URL) => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ cod: 401, message: url.pathname.startsWith('/data/3.0/') ? 'Invalid API key secret. Please see the FAQ.' : 'Not allowed' }),
    }));
    const err = await openWeatherMap.fetch({ latitude: 1, longitude: 1, apiKey: 'secret' }).catch((e: Error) => e);
    expect((err as Error).message).toBe('OpenWeatherMap refused the key for One Call 4.0 and 3.0: check that it has the One Call API subscription (OpenWeatherMap: "Invalid API key …. Please see the FAQ.")');
  });

  it('says what is wrong with the key, without the key in the message', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 401, text: async () => '{"cod":401}' }));
    const err = await openWeatherMap.fetch({ latitude: 1, longitude: 1, apiKey: 'secret' }).catch((e: Error) => e);
    expect((err as Error).message).toBe('OpenWeatherMap refused the key for One Call 4.0 and 3.0: check that it has the One Call API subscription');
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 429, text: async () => '' }));
    await expect(openWeatherMap.fetch({ latitude: 1, longitude: 1, apiKey: 'secret' })).rejects.toThrow('daily call limit');
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND api.openweathermap.org') });
    });
    const down = await openWeatherMap.fetch({ latitude: 1, longitude: 1, apiKey: 'secret' }).catch((e: Error) => e);
    expect((down as Error).message).not.toContain('secret');
  });
});
