import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-weather-prompt-'));
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb } = await import('../src/db/index.js');
const { setHubLocation } = await import('../src/lib/location.js');
const { clearWeatherCache } = await import('../src/lib/weather/index.js');
const { forecastFromOpenMeteo } = await import('../src/lib/weather/openmeteo.js');
const { conditionText, daypart, promptWeather, usesWeather } = await import('../src/lib/weather/prompt.js');
const { buildPrompt, placeText, promptLocationVars } = await import('../src/lib/ai/generate.js');
type Cfg = Parameters<typeof buildPrompt>[0];

const db = (ensureDirs(), openDb(config.dbPath));

afterEach(() => {
  vi.unstubAllGlobals();
  clearWeatherCache();
});

const hours = (day: string) => Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`);
const answer = (now: string, code = 61, temperature = 8.6) => ({
  current: { time: now, temperature_2m: temperature, weather_code: code, is_day: 1, wind_speed_10m: 10 },
  hourly: { time: hours('2026-11-23'), temperature_2m: Array(24).fill(8), weather_code: Array(24).fill(code), is_day: Array(24).fill(1), wind_speed_10m: Array(24).fill(5), precipitation_probability: Array(24).fill(50) },
  daily: { time: ['2026-11-23'], weather_code: [code], temperature_2m_max: [11], temperature_2m_min: [4], precipitation_probability_max: [70], sunrise: ['2026-11-23T08:02'], sunset: ['2026-11-23T17:44'] },
});
const reply = (body: unknown) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
const cfg = (prompt: string, hoursAhead = 0): Cfg => ({ source: 'prompt', prompt, feedUrl: '', keep: 20, panel: null, orientation: 'portrait', negative: '', hoursAhead });

describe('weather in AI prompts', () => {
  it('names the sky in words an image model knows', () => {
    expect([0, 1, 2, 3, 45, 53, 61, 65, 81, 82, 71, 75, 95].map(conditionText)).toEqual([
      'clear sky', 'mostly clear sky', 'partly cloudy sky', 'overcast sky', 'fog', 'drizzle', 'rain', 'heavy rain', 'rain', 'heavy rain', 'snow', 'heavy snow', 'thunderstorm',
    ]);
  });

  it('tells the part of the day from the sun', () => {
    const at = (hhmm: string) => daypart(`2026-11-23T${hhmm}`, '2026-11-23T08:02', '2026-11-23T17:44');
    expect(['03:00', '07:30', '10:00', '15:00', '17:30', '19:00', '23:00'].map(at)).toEqual(['night', 'dawn', 'morning', 'afternoon', 'dusk', 'evening', 'night']);
    // Without sun times, by the clock.
    expect(daypart('2026-11-23T10:00', null, null)).toBe('morning');
  });

  it('fills the weather placeholders from the forecast', () => {
    expect(promptWeather(forecastFromOpenMeteo(answer('2026-11-23T17:20')))).toEqual({
      condition: 'rain', temperature: '9°C', daypart: 'dusk', sunrise: '08:02', sunset: '17:44',
    });
    expect(usesWeather('A harbour at {daypart}')).toBe(true);
    expect(usesWeather('A harbour at {time}')).toBe(false);
  });

  it('looks ahead when the collection asks for the weather in some hours', async () => {
    // Made at 01:10: now it is night, 9°C; at 13:00 (12 hours on) it is the afternoon, 8°C.
    const f = forecastFromOpenMeteo(answer('2026-11-23T01:10'));
    expect(promptWeather(f)).toMatchObject({ daypart: 'night', temperature: '9°C' });
    expect(promptWeather(f, 12)).toMatchObject({ daypart: 'afternoon', temperature: '8°C', sunrise: '08:02' });
    setHubLocation(db, { name: 'Lasarte', region: '', country: 'Spain', countryCode: 'ES', latitude: 43.27, longitude: -2.01 });
    vi.stubGlobal('fetch', async () => reply(answer('2026-11-23T01:10')));
    expect(await promptLocationVars(db, cfg('{daypart}', 12), undefined)).toMatchObject({ daypart: 'afternoon' });
    setHubLocation(db, null);
    // The date, time and season move with it: 31 December 23:20 + 1 hour is New Year's Day, 00:00.
    const at = new Date(2026, 11, 31, 23, 20).getTime();
    expect((await buildPrompt(cfg('{date} {time} {season}'), [], {}, at)).prompt).toBe('Thursday, 31 December 2026 23:00 winter');
    expect((await buildPrompt(cfg('{date} {time} {season}', 1), [], {}, at)).prompt).toBe('Friday, 1 January 2027 00:00 winter');
    expect((await buildPrompt(cfg('{season}', 47), [], {}, new Date(2026, 1, 28, 12).getTime())).prompt).toBe('spring');
  });

  it('asks for the weather only when the prompt uses it, and fails readably without it', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => (calls++, reply(answer('2026-11-23T17:20', 3))));
    expect(await promptLocationVars(db, cfg('A harbour at {time}'), undefined)).toEqual({});
    await expect(promptLocationVars(db, cfg('A harbour, {condition}'), undefined)).rejects.toThrow('there is no location');
    expect(calls).toBe(0);

    setHubLocation(db, { name: 'Lasarte', region: '', country: 'Spain', countryCode: 'ES', latitude: 43.27, longitude: -2.01 });
    const vars = await promptLocationVars(db, cfg('A harbour at {daypart}, {condition}, {temperature}'), undefined);
    expect((await buildPrompt(cfg('A harbour at {daypart}, {condition}, {temperature}'), [], vars)).prompt).toBe('A harbour at dusk, overcast sky, 9°C');

    clearWeatherCache();
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, text: async () => '' }));
    await expect(promptLocationVars(db, cfg('{condition}'), undefined)).rejects.toThrow('No weather for the prompt: Open-Meteo answered 503');
    setHubLocation(db, null);
  });

  it('names the place of the Canvas, without asking for the weather', async () => {
    expect(placeText({ name: 'Lasarte', region: 'Basque Country', country: 'Spain', countryCode: 'ES', latitude: 43.27, longitude: -2.01 })).toBe('Lasarte, Basque Country, Spain');
    expect(placeText({ name: 'Monaco', region: '', country: 'Monaco', countryCode: 'MC', latitude: 43.73, longitude: 7.42 })).toBe('Monaco');
    let calls = 0;
    vi.stubGlobal('fetch', async () => (calls++, reply(answer('2026-11-23T17:20'))));
    await expect(promptLocationVars(db, cfg('A street in {place}'), undefined)).rejects.toThrow('there is no location');
    setHubLocation(db, { name: 'Lasarte', region: 'Basque Country', country: 'Spain', countryCode: 'ES', latitude: 43.27, longitude: -2.01 });
    const vars = await promptLocationVars(db, cfg('A street in {place}'), undefined);
    expect(vars).toEqual({ place: 'Lasarte, Basque Country, Spain' });
    expect(calls).toBe(0);
    expect((await buildPrompt(cfg('A street in {place}'), [], vars)).prompt).toBe('A street in Lasarte, Basque Country, Spain');
    // With the weather too, both come from the same place.
    expect(await promptLocationVars(db, cfg('{place}, {condition}'), undefined)).toMatchObject({ place: 'Lasarte, Basque Country, Spain', condition: 'rain' });
    setHubLocation(db, null);
  });
});
