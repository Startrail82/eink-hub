import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-report-'));
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, setSetting, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { cleanLook, DEFAULT_LOOK, renderWeatherReport, themeFor } = await import('../src/imaging/weatherReport.js');
const { clearWeatherCache } = await import('../src/lib/weather/index.js');
type Forecast = import('../src/lib/weather/index.js').WeatherForecast;

const db = (ensureDirs(), openDb(config.dbPath));
afterEach(() => {
  vi.unstubAllGlobals();
  clearWeatherCache();
});

const hours = (day: string) => Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`);
const forecast: Forecast = {
  current: { time: '2026-12-04T14:20', code: 3, temperature: 7.4, wind: 18, isDay: true },
  hourly: [...hours('2026-12-04'), ...hours('2026-12-05')].map((time, i) => ({ time, code: 3, temperature: i % 10, wind: 10, isDay: true, rain: i })),
  daily: [4, 5, 6, 7].map((d) => ({ date: `2026-12-0${d}`, code: 3, high: 9, low: 2, rain: 40, sunrise: `2026-12-0${d}T08:31`, sunset: `2026-12-0${d}T16:44` })),
};

describe('weather report picture', () => {
  it('is exactly the size asked for, tall or wide', async () => {
    for (const [width, height] of [[1200, 1600], [1600, 1200], [800, 480]]) {
      const meta = await sharp(await renderWeatherReport(forecast, { width, height, place: 'Boechout', lang: 'nl' })).metadata();
      expect([meta.width, meta.height]).toEqual([width, height]);
    }
  });

  it('shows no hours when the forecast is already past, and a wind in the unit of the temperature', async () => {
    const stale: Forecast = { ...forecast, current: { ...forecast.current, time: '2026-12-09T14:20' } };
    const opts = { width: 600, height: 800, place: 'X', lang: 'en' as const };
    const noHours = await renderWeatherReport(stale, { ...opts, look: { ...DEFAULT_LOOK, hours: false } });
    expect((await renderWeatherReport(stale, { ...opts, look: DEFAULT_LOOK })).equals(noHours)).toBe(true);
    const c = await renderWeatherReport(forecast, { ...opts, look: DEFAULT_LOOK });
    const f = await renderWeatherReport(forecast, { ...opts, look: { ...DEFAULT_LOOK, unit: 'f' } });
    expect(c.equals(f)).toBe(false);
  });

  it('draws a long place name inside the picture', async () => {
    for (const [width, height] of [[1600, 1200], [600, 800]]) {
      const meta = await sharp(await renderWeatherReport(forecast, { width, height, place: 'Donostia / San Sebastián, Gipuzkoa, Euskadi, España', lang: 'en' })).metadata();
      expect([meta.width, meta.height]).toEqual([width, height]);
    }
  });

  it('takes its colour from the sky', () => {
    expect(themeFor(0, true).bg).not.toBe(themeFor(0, false).bg);
    expect(themeFor(63, true).bg).toBe('#2f5fa8');
  });

  it('draws the place it is given', async () => {
    const a = await renderWeatherReport(forecast, { width: 600, height: 800, place: 'Boechout', lang: 'en' });
    const b = await renderWeatherReport(forecast, { width: 600, height: 800, place: 'Antwerpen', lang: 'en' });
    expect(a.equals(b)).toBe(false);
  });
});

describe('weather report settings', () => {
  it('fills in whatever is missing or odd with the defaults', () => {
    expect(cleanLook(undefined)).toEqual(DEFAULT_LOOK);
    expect(cleanLook({ hours: false, hoursStep: 4, days: 9, colour: 'pink', unit: 'f' })).toEqual({ ...DEFAULT_LOOK, hours: false, unit: 'f' });
    expect(cleanLook({ hoursStep: 6, days: 1, colour: 'red' })).toMatchObject({ hoursStep: 6, days: 1, colour: 'red' });
  });

  it('draws any combination at the size asked for, and the choices change the picture', async () => {
    const bare = { details: false, hours: false, days: 0 as const, sun: false };
    for (const [width, height] of [[1200, 1600], [1600, 1200]]) {
      for (const look of [{ ...DEFAULT_LOOK, ...bare }, { ...DEFAULT_LOOK, hours: false }, { ...DEFAULT_LOOK, days: 0 as const, sun: false }]) {
        const meta = await sharp(await renderWeatherReport(forecast, { width, height, place: 'X', lang: 'en', look })).metadata();
        expect([meta.width, meta.height]).toEqual([width, height]);
      }
    }
    const base = await renderWeatherReport(forecast, { width: 600, height: 800, place: 'X', lang: 'en', look: DEFAULT_LOOK });
    for (const change of [{ unit: 'f' as const }, { colour: 'green' as const }, { days: 1 as const }, { hoursStep: 1 as const }]) {
      const other = await renderWeatherReport(forecast, { width: 600, height: 800, place: 'X', lang: 'en', look: { ...DEFAULT_LOOK, ...change } });
      expect(other.equals(base)).toBe(false);
    }
  });
});

describe('weather report collection', () => {
  const answer = {
    current: { time: '2026-12-04T14:20', temperature_2m: 7, weather_code: 3, is_day: 1, wind_speed_10m: 10 },
    hourly: {
      time: [...hours('2026-12-04'), ...hours('2026-12-05')],
      temperature_2m: Array(48).fill(5),
      weather_code: Array(48).fill(3),
      is_day: Array(48).fill(1),
      wind_speed_10m: Array(48).fill(10),
      precipitation_probability: Array(48).fill(10),
    },
    daily: {
      time: ['2026-12-04', '2026-12-05'],
      weather_code: [3, 3],
      temperature_2m_max: [9, 8],
      temperature_2m_min: [2, 1],
      precipitation_probability_max: [20, 30],
      sunrise: ['2026-12-04T08:31', '2026-12-05T08:32'],
      sunset: ['2026-12-04T16:44', '2026-12-05T16:44'],
    },
  };

  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  beforeAll(async () => {
    app = (await buildApp(db, { logger: false })).app;
  });
  afterAll(() => app.close());

  it('makes a picture on creation, and says so when there is no location', async () => {
    const noPlace = await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Weer', type: 'weather' } });
    expect(noPlace.statusCode).toBe(200);
    expect(noPlace.json().itemCount).toBe(0);
    expect(noPlace.json().syncError).toMatch(/location|locatie|ubicaci/i);

    setSetting(db, 'location', JSON.stringify({ name: 'Boechout', region: 'Flanders', country: 'Belgium', countryCode: 'BE', latitude: 51.16, longitude: 4.5 }));
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => JSON.stringify(answer) }));
    const res = await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Weer 2', type: 'weather' } });
    const col = res.json();
    expect(col.syncError).toBeNull();
    expect(col.itemCount).toBe(1);
    expect(db.select().from(schema.images).all().some((i) => i.originalName?.startsWith(`weather-${col.id}-`))).toBe(true);

    // The preview draws the settings being edited, not the saved ones, and its own place when it has one.
    const preview = await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { collectionId: col.id, config: { colour: 'red', location: { name: 'Gent', latitude: 51.05, longitude: 3.72 } } } });
    expect(preview.statusCode).toBe(200);
    expect(preview.headers['content-type']).toBe('image/png');
    expect((await sharp(preview.rawPayload).metadata()).width).toBeLessThanOrEqual(700);

    // A report that does not exist yet has no Canvas: the preview uses the hub's place.
    const fresh = await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { config: { unit: 'f' } } });
    expect(fresh.statusCode).toBe(200);
    expect(fresh.headers['content-type']).toBe('image/png');
    const manual = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Hand', type: 'manual' } })).json();
    const wrong = await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { collectionId: manual.id, config: {} } });
    expect(wrong.statusCode).toBe(400);
  });

  it('keeps what a new report starts with, and a report keeps its own copy', async () => {
    expect((await app.inject({ url: '/api/settings/weather-report' })).json()).toMatchObject({ unit: 'c', colour: 'auto', location: null });
    const saved = await app.inject({ method: 'PUT', url: '/api/settings/weather-report', payload: { unit: 'f', colour: 'pink', days: 1 } });
    expect(saved.json()).toMatchObject({ unit: 'f', colour: 'auto', days: 1 });
    expect((await app.inject({ url: '/api/settings/weather-report' })).json()).toMatchObject({ unit: 'f', days: 1 });
  });
});
