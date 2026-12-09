import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-report-'));
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, setSetting, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { cleanLook, DEFAULT_LOOK, renderWeatherReport, themeFor, themeOf } = await import('../src/imaging/weatherReport.js');
const { clearWeatherCache } = await import('../src/lib/weather/index.js');
const { cleanReportConfig } = await import('../src/lib/weather/report.js');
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
    const f = await renderWeatherReport(forecast, { ...opts, look: DEFAULT_LOOK, unit: 'f' });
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
    // The unit is the hub's now: one a report kept from before is left out.
    expect(cleanLook({ hours: false, hoursStep: 4, days: 9, colour: 'pink', unit: 'f' })).toEqual({ ...DEFAULT_LOOK, hours: false });
    // The named colours of the first version still read, as the colour they stood for.
    expect(cleanLook({ hoursStep: 6, days: 1, colour: 'red' })).toMatchObject({ hoursStep: 6, days: 1, colour: '#c8452f' });
    // A colour of your own, with a text colour of your own or none (black or white, whichever reads best).
    expect(cleanLook({ colour: '#3A7D44', text: '#FFEE00' })).toMatchObject({ colour: '#3a7d44', text: '#ffee00' });
    expect(cleanLook({ colour: '#3a7d44', text: 'white' })).toMatchObject({ colour: '#3a7d44', text: null });
    // With the colour following the weather, a text colour means nothing.
    expect(cleanLook({ colour: 'auto', text: '#ffee00' })).toMatchObject({ colour: 'auto', text: null });
  });

  it("keeps the orientation chosen, else none (the Canvas's)", () => {
    expect(cleanReportConfig({}).orientation).toBeNull();
    expect(cleanReportConfig({ orientation: 'landscape' }).orientation).toBe('landscape');
    expect(cleanReportConfig({ orientation: 'sideways' }).orientation).toBeNull();
  });

  it('keeps 4 pictures unless told otherwise, 0 for all', () => {
    expect(cleanReportConfig({}).keep).toBe(4);
    expect(cleanReportConfig({ keep: 10 }).keep).toBe(10);
    expect(cleanReportConfig({ keep: 0 }).keep).toBe(0);
    expect(cleanReportConfig({ keep: -2 }).keep).toBe(4);
    expect(cleanReportConfig({ keep: 'many' }).keep).toBe(4);
  });

  it('picks black or white text for a colour of your own', () => {
    expect(themeOf('#f2c744', null).fg).toBe('#1d1c1a');
    expect(themeOf('#16213a', null).fg).toBe('#ffffff');
    expect(themeOf('#16213a', '#ffee00').fg).toBe('#ffee00');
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
    for (const change of [{ colour: '#3a7d44' }, { colour: '#3a7d44', text: '#ffee00' }, { days: 1 as const }, { hoursStep: 1 as const }]) {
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

    // Made on its side when chosen so, even with no Canvas to take the shape from.
    const wide = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Weer breed', type: 'weather', config: { orientation: 'landscape' } } })).json();
    const pic = db.select().from(schema.images).all().find((i) => i.originalName?.startsWith(`weather-${wide.id}-`));
    expect(pic!.width! > pic!.height!).toBe(true);

    // The preview draws the settings being edited, not the saved ones, and its own place when it has one.
    const preview = await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { collectionId: col.id, config: { colour: 'red', location: { name: 'Gent', latitude: 51.05, longitude: 3.72 } } } });
    expect(preview.statusCode).toBe(200);
    expect(preview.headers['content-type']).toBe('image/png');
    expect((await sharp(preview.rawPayload).metadata()).width).toBeLessThanOrEqual(700);

    // Upright or on its side, whatever the Canvas.
    for (const orientation of ['portrait', 'landscape'] as const) {
      const turned = await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { collectionId: col.id, config: {}, orientation } });
      const m = await sharp(turned.rawPayload).metadata();
      expect(m.width! > m.height!).toBe(orientation === 'landscape');
    }

    // A report that does not exist yet has no Canvas: the preview uses the hub's place.
    const fresh = await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { config: { days: 1 } } });
    expect(fresh.statusCode).toBe(200);
    expect(fresh.headers['content-type']).toBe('image/png');
    const manual = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Hand', type: 'manual' } })).json();
    const wrong = await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { collectionId: manual.id, config: {} } });
    expect(wrong.statusCode).toBe(400);
  });

  it('is made again for a Canvas that changes size, as a browser going full screen does', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => JSON.stringify(answer) }));
    const frame = (await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'virtual' } })).json();
    const key = (await app.inject({ method: 'POST', url: `/v/${frame.upstreamToken}/pair` })).json().key as string;
    const display = (w: number, h: number) => app.inject({ url: `/v/${frame.upstreamToken}/display?w=${w}&h=${h}`, headers: { 'x-kiosk-key': key } });
    const row = () => db.select().from(schema.frames).where(eq(schema.frames.id, frame.id)).get()!;
    await display(1600, 900); // the welcome

    const col = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Op het scherm', type: 'weather', config: { orientation: 'landscape' } } })).json();
    await app.inject({ method: 'POST', url: `/api/frames/${frame.id}/assignments`, payload: { collectionId: col.id, schedule: { kind: 'interval', hours: 1 } } });
    const first = db.select().from(schema.images).all().find((i) => i.originalName?.startsWith(`weather-${col.id}-`))!;
    await app.inject({ method: 'POST', url: `/api/frames/${frame.id}/display`, payload: { imageId: first.id } });
    await display(1600, 900);
    expect(row().currentImageId).toBe(first.id);

    // Full screen: a new picture for the new size, queued for the next check.
    await display(1920, 1080);
    await vi.waitFor(() => expect(row().pendingImageId).not.toBeNull(), { timeout: 5000 });
    const remade = db.select().from(schema.images).where(eq(schema.images.id, row().pendingImageId!)).get()!;
    expect([remade.width, remade.height]).toEqual([1920, 1080]);
    await display(1920, 1080);
    expect(row().currentImageId).toBe(remade.id);

    // At the next change the newest report is shown again, never an older one made for another size.
    const assignment = db.select().from(schema.assignments).where(eq(schema.assignments.frameId, frame.id)).get()!;
    db.update(schema.assignments).set({ nextChange: Date.now() - 1000 }).where(eq(schema.assignments.id, assignment.id)).run();
    await display(1920, 1080);
    expect(row().currentImageId).toBe(remade.id);
    expect(db.select().from(schema.assignments).where(eq(schema.assignments.id, assignment.id)).get()!.lastChange).not.toBeNull();
    // ...and as it is already on screen, nothing is sent again.
    expect(db.select().from(schema.history).all().filter((h) => h.frameId === frame.id && h.imageId === remade.id)).toHaveLength(1);
    // ...and as it is already on screen, nothing is sent again.
    expect(db.select().from(schema.history).all().filter((h) => h.frameId === frame.id && h.imageId === remade.id)).toHaveLength(1);

    // Any other photo is only fitted to the new size: nothing is made.
    const { saveLocalUpload } = await import('../src/lib/images.js');
    const photo = await saveLocalUpload(db, await sharp({ create: { width: 800, height: 600, channels: 3, background: '#3d7ac6' } }).jpeg().toBuffer(), 'blue.jpg');
    await app.inject({ method: 'POST', url: `/api/frames/${frame.id}/display`, payload: { imageId: photo.id } });
    await display(1920, 1080);
    expect(row().currentImageId).toBe(photo.id);
    const count = db.select().from(schema.images).all().length;
    await display(1280, 720);
    await new Promise((r) => setTimeout(r, 300));
    expect(db.select().from(schema.images).all().length).toBe(count);
    expect(row().pendingImageId).toBeNull();
  });

  it("draws in the hub's unit, set with the weather source", async () => {
    expect((await app.inject({ url: '/api/settings/weather' })).json().unit).toBe('c');
    const draw = async () => (await app.inject({ method: 'POST', url: '/api/weather/report-preview', payload: { config: {} } })).rawPayload;
    const celsius = await draw();
    expect((await app.inject({ method: 'PUT', url: '/api/settings/weather', payload: { unit: 'f' } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/settings/weather' })).json().unit).toBe('f');
    expect((await draw()).equals(celsius)).toBe(false);
    // Anything else is left out.
    await app.inject({ method: 'PUT', url: '/api/settings/weather', payload: { unit: 'kelvin' } });
    expect((await app.inject({ url: '/api/settings/weather' })).json().unit).toBe('f');
    await app.inject({ method: 'PUT', url: '/api/settings/weather', payload: { unit: 'c' } });
  });
});
