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
const { buildPrompt, promptWeatherFor } = await import('../src/lib/ai/generate.js');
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
const cfg = (prompt: string): Cfg => ({ source: 'prompt', prompt, feedUrl: '', keep: 20, panel: null, orientation: 'portrait' });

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

  it('asks for the weather only when the prompt uses it, and fails readably without it', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => (calls++, reply(answer('2026-11-23T17:20', 3))));
    expect(await promptWeatherFor(db, cfg('A harbour at {time}'), undefined)).toEqual({});
    await expect(promptWeatherFor(db, cfg('A harbour, {condition}'), undefined)).rejects.toThrow('no location');
    expect(calls).toBe(0);

    setHubLocation(db, { name: 'Lasarte', region: '', country: 'Spain', countryCode: 'ES', latitude: 43.27, longitude: -2.01 });
    const vars = await promptWeatherFor(db, cfg('A harbour at {daypart}, {condition}, {temperature}'), undefined);
    expect((await buildPrompt(cfg('A harbour at {daypart}, {condition}, {temperature}'), [], vars)).prompt).toBe('A harbour at dusk, overcast sky, 9°C');

    clearWeatherCache();
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, text: async () => '' }));
    await expect(promptWeatherFor(db, cfg('{condition}'), undefined)).rejects.toThrow('No weather for the prompt: Open-Meteo answered 503');
    setHubLocation(db, null);
  });
});
