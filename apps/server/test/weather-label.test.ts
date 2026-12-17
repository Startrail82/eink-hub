import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-weather-label-'));
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { photoCaption, renderFor, saveLocalUpload } = await import('../src/lib/images.js');
const { clearWeatherCache, snapshotAt } = await import('../src/lib/weather/index.js');
const { cleanWeatherLabel, skyIcon, weatherCaption } = await import('../src/lib/weather/caption.js');
const { iconSvg, iconToken, splitCaption } = await import('../src/imaging/icons.js');
const { renderForFrame } = await import('../src/imaging/pipeline.js');
const { forecastFromOpenMeteo } = await import('../src/lib/weather/openmeteo.js');
const sharp = (await import('sharp')).default;

const db = (ensureDirs(), openDb(config.dbPath));

afterEach(() => {
  vi.unstubAllGlobals();
  clearWeatherCache();
});

const hours = (day: string) => Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`);
const days = ['2026-11-23', '2026-11-24', '2026-11-25'];

/** Three days of Open-Meteo answer, with `now` as the current local time. */
const answer = (now: string) => ({
  current: { time: now, temperature_2m: 5, weather_code: 3, is_day: 1, wind_speed_10m: 10 },
  hourly: {
    time: days.flatMap(hours),
    temperature_2m: Array.from({ length: 72 }, () => 5),
    weather_code: Array.from({ length: 72 }, () => 3),
    is_day: Array.from({ length: 72 }, () => 1),
    wind_speed_10m: Array.from({ length: 72 }, () => 10),
    precipitation_probability: Array.from({ length: 72 }, () => 10),
  },
  daily: {
    time: days,
    weather_code: [3, 61, 0],
    temperature_2m_max: [9.6, 4.2, 12],
    temperature_2m_min: [2.1, -1.4, 3],
    precipitation_probability_max: [80, 20, null],
    sunrise: days.map((d) => `${d}T08:00`),
    sunset: days.map((d) => `${d}T16:45`),
  },
});
const reply = (body: unknown) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });

describe('weather label options', () => {
  it('keeps only a valid choice', () => {
    expect(cleanWeatherLabel(undefined)).toBeUndefined();
    expect(cleanWeatherLabel(null)).toBeNull();
    expect(cleanWeatherLabel(false)).toBeNull();
    expect(cleanWeatherLabel({ icon: false, highLow: false, rain: false, hours: 3 })).toBeNull();
    expect(cleanWeatherLabel({ highLow: true, rain: 'yes', hours: 99 })).toEqual({ icon: false, highLow: true, rain: false, hours: 47 });
    expect(cleanWeatherLabel({ rain: true, hours: -2 })).toEqual({ icon: false, highLow: false, rain: true, hours: 0 });
    expect(cleanWeatherLabel({ icon: true })).toEqual({ icon: true, highLow: false, rain: false, hours: 0 });
  });
});

describe('weather caption', () => {
  const f = forecastFromOpenMeteo(answer('2026-11-23T06:50'));
  const both = { highLow: true, rain: true, hours: 0 };

  it("shows the day's low, high and rain, in the hub's language", () => {
    expect(weatherCaption(snapshotAt(f), both, 'en', '2026-11-23')).toBe('low 2°, high 10° · 80% rain');
    expect(weatherCaption(snapshotAt(f), both, 'es', '2026-11-23')).toBe('mín. 2°, máx. 10° · 80 % lluvia');
    expect(weatherCaption(snapshotAt(f), { ...both, rain: false }, 'en', '2026-11-23')).toBe('low 2°, high 10°');
  });

  it('names the day when looking ahead to another one', () => {
    expect(weatherCaption(snapshotAt(f, 20), both, 'en', '2026-11-23')).toBe('Tomorrow: low -1°, high 4° · 20% rain');
    expect(weatherCaption(snapshotAt(f, 20), both, 'es', '2026-11-23')).toBe('Mañana: mín. -1°, máx. 4° · 20 % lluvia');
    expect(weatherCaption(snapshotAt(f, 44), both, 'en', '2026-11-23')).toBe('Wednesday: low 3°, high 12°');
  });

  it('puts an icon for the sky of that moment before the temperatures', () => {
    const icon = { ...both, icon: true };
    expect(weatherCaption(snapshotAt(f), icon, 'en', '2026-11-23')).toBe(`${iconToken('cloud')} low 2°, high 10° · 80% rain`);
    expect(weatherCaption(snapshotAt(f, 20), { ...icon, rain: false }, 'en', '2026-11-23')).toBe(`Tomorrow: ${iconToken('cloud')} low -1°, high 4°`);
    expect(weatherCaption(snapshotAt(f, 44), { icon: true, highLow: false, rain: true, hours: 44 }, 'en', '2026-11-23')).toBe(`Wednesday: ${iconToken('cloud')}`);
    expect([0, 2, 3, 45, 53, 63, 81, 73, 86, 95].map((c) => skyIcon(c, true))).toEqual([
      'sun', 'cloud-sun', 'cloud', 'cloud-fog', 'cloud-drizzle', 'cloud-rain', 'cloud-rain', 'cloud-snow', 'cloud-snow', 'cloud-lightning',
    ]);
    expect([skyIcon(0, false), skyIcon(2, false)]).toEqual(['moon', 'cloud-moon']);
  });

  it('is empty when the provider has none of what was chosen', () => {
    expect(weatherCaption(snapshotAt(f, 44), { highLow: false, rain: true, hours: 44 }, 'en', '2026-11-23')).toBeNull();
  });

  it('goes after the date and the place', () => {
    expect(photoCaption({ takenAt: Date.UTC(2019, 9, 6, 12), city: 'Rome', country: 'Italy' }, { lang: 'en', showDate: true, location: 'city_country', weather: 'low 2°, high 10°' })).toBe(
      '6 October 2019 · Rome, Italy · low 2°, high 10°',
    );
  });
});

describe('icons in the label', () => {
  it('splits a caption into text and icons', () => {
    expect(splitCaption(`6 Oct · Tomorrow: ${iconToken('cloud-rain')} low 2°`)).toEqual([{ text: '6 Oct · Tomorrow:' }, { icon: 'cloud-rain' }, { text: 'low 2°' }]);
    expect(splitCaption('plain text')).toEqual([{ text: 'plain text' }]);
    expect(splitCaption(`${iconToken('sun')}`)).toEqual([{ icon: 'sun' }]);
    // An unknown name is dropped, not drawn as text.
    expect(splitCaption('a nope b')).toEqual([{ text: 'a' }, { text: 'b' }]);
  });

  it('draws the icon as Lucide strokes in the text colour', async () => {
    const svg = iconSvg('cloud-rain', 20, '#123456').toString();
    expect(svg).toContain('stroke="#123456"');
    expect(svg).toContain('<path d="M16 14v6"/>');
    const src = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#4a6b8a' } }).jpeg().toBuffer();
    const opts = { width: 600, height: 800, landscape: false, rotate: 0, fit: 'cover' as const, bg: '#ffffff', format: { type: 'png' as const } };
    const withIcon = await renderForFrame(src, { ...opts, caption: `${iconToken('sun')} low 2°` });
    const without = await renderForFrame(src, { ...opts, caption: 'low 2°' });
    // The icon is drawn in the white of the text: more white in the band the label is written in.
    const whiteIn = async (png: Buffer) => {
      const { data, info } = await sharp(png).extract({ left: 0, top: 740, width: 600, height: 40 }).raw().toBuffer({ resolveWithObject: true });
      let n = 0;
      for (let i = 0; i < data.length; i += info.channels) if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) n++;
      return n;
    };
    expect(await whiteIn(withIcon)).toBeGreaterThan((await whiteIn(without)) + 10);
  });
});

describe('on the picture and in schedules', () => {
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let frameId: number;
  let imageId: number;
  beforeAll(async () => {
    app = (await buildApp(db, { logger: false })).app;
    frameId = db.insert(schema.frames).values({ name: 'Test', host: '127.0.0.1:1', upstreamToken: 'weather-label', mode: 'push', createdAt: Date.now() }).returning().get().id;
    const jpeg = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#336699' } }).jpeg().toBuffer();
    imageId = (await saveLocalUpload(db, jpeg, 'blue.jpg')).id;
  });
  afterAll(() => app.close());

  const frame = () => db.select().from(schema.frames).where(eq(schema.frames.id, frameId)).get()!;
  const image = () => db.select().from(schema.images).where(eq(schema.images.id, imageId)).get()!;
  const ctx = () => ({ db, log: app.log }) as never;
  const weather = { highLow: true, rain: true, hours: 0 };
  const setHub = (location: unknown) => app.inject({ method: 'PUT', url: '/api/settings', payload: { location } });

  it('adds the weather to the picture, and leaves it out without a location or an answer', async () => {
    const plain = (await renderFor(ctx(), image(), frame(), {})).hash;
    // No location yet: nothing to ask, the same picture.
    expect((await renderFor(ctx(), image(), frame(), { weather })).hash).toBe(plain);

    await setHub({ name: 'Boechout', country: 'Belgium', countryCode: 'BE', latitude: 51.16, longitude: 4.49 });
    vi.stubGlobal('fetch', async () => reply(answer('2026-11-23T06:50')));
    const withWeather = (await renderFor(ctx(), image(), frame(), { weather })).hash;
    expect(withWeather).not.toBe(plain);

    clearWeatherCache();
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, text: async () => '' }));
    expect((await renderFor(ctx(), image(), frame(), { weather })).hash).toBe(plain);
    // Junk sent by a client counts as no weather.
    expect((await renderFor(ctx(), image(), frame(), { weather: 'sunny' as never })).hash).toBe(plain);
  });

  it('previews the weather part for a Canvas', async () => {
    const label = (body: object) => app.inject({ method: 'POST', url: '/api/weather/label', payload: { frameId, ...body } }).then((r) => r.json());
    vi.stubGlobal('fetch', async () => reply(answer('2026-11-23T06:50')));
    expect(await label({ weather })).toMatchObject({ place: { name: 'Boechout' }, text: 'low 2°, high 10° · 80% rain', error: null });
    expect(await label({ weather: null })).toMatchObject({ text: null, error: null });
    clearWeatherCache();
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, text: async () => '' }));
    expect(await label({ weather })).toMatchObject({ text: null, error: 'Open-Meteo answered with an error (503)', detail: 'Open-Meteo answered 503' });
    await setHub(null);
    expect(await label({ weather })).toEqual({ place: null, text: null, error: null });
  });

  it('saves the weather on a schedule, and keeps it for older clients', async () => {
    const col = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Manual', type: 'manual' } })).json();
    const put = async (payload: object) =>
      (await app.inject({ method: 'PUT', url: `/api/frames/${frameId}/assignment`, payload: { collectionId: col.id, ...payload } })).json();
    expect(await put({})).toMatchObject({ showWeather: null });
    expect(await put({ weather: { highLow: true, rain: false, hours: 6 } })).toMatchObject({ showWeather: { highLow: true, rain: false, hours: 6 } });
    expect(await put({ fit: 'contain' })).toMatchObject({ showWeather: { highLow: true, rain: false, hours: 6 } });
    expect(await put({ weather: null })).toMatchObject({ showWeather: null });
  });
});
