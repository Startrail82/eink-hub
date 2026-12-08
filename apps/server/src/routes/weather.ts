import type { FastifyInstance } from 'fastify';
import { setSetting } from '../db/index.js';
import { hubLang, requestLang, tr, type Lang } from '../i18n.js';
import { HttpError, type Ctx } from '../lib/context.js';
import { getCollection } from '../lib/collections.js';
import { getFrame } from '../lib/display.js';
import { frameLocation, hubLocation } from '../lib/location.js';
import { cleanWeatherLabel, weatherLabelText } from '../lib/weather/caption.js';
import { fetchSnapshot, saveWeatherConfig, snapshotAt, weatherConfig, weatherProviders, WeatherError, type WeatherConfig } from '../lib/weather/index.js';
import { errorBody } from '../lib/errors.js';
import { buildReport, cleanReportConfig, reportDefaults, saveReportDefaults } from '../lib/weather/report.js';
import { recordServiceError } from '../lib/servicelog.js';

/** `{ error, detail }` for a failed weather answer: the reason in the user's language, or a general one for a bug. */
function weatherFailure(lang: Lang, err: unknown): { error: string; detail?: string } {
  if (err instanceof WeatherError) return errorBody(lang, err);
  return { error: tr(lang, 'weather_unavailable'), detail: (err as Error)?.message };
}

/** Hub-wide choice of weather source. The key is never sent back, only whether one is set. */
export function weatherRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  app.get('/api/settings/weather', async () => {
    const { apiKey, ...c } = weatherConfig(db);
    return { ...c, apiKeySet: !!apiKey, providers: weatherProviders.map((p) => ({ id: p.id, name: p.name, key: p.key })) };
  });

  app.put<{ Body: Partial<WeatherConfig> }>('/api/settings/weather', async (req) => {
    const b = req.body ?? {};
    if (b.provider !== undefined && !weatherProviders.some((p) => p.id === b.provider)) throw new HttpError(400, 'weather_provider_unknown', { provider: String(b.provider) });
    saveWeatherConfig(db, typeof b.apiKey === 'string' && b.apiKey ? { provider: b.provider, apiKey: b.apiKey } : { provider: b.provider });
    return { ok: true };
  });

  /**
   * Try a source with the key typed (not saved yet), else the saved one when it is for that same
   * source, so a key is never sent to another service. Asks the service itself, not the cache,
   * for the hub's location (Greenwich before one is set).
   */
  app.post<{ Body: Partial<WeatherConfig> }>('/api/settings/weather/test', async (req) => {
    const b = req.body ?? {};
    const saved = weatherConfig(db);
    const provider = weatherProviders.find((p) => p.id === (b.provider ?? saved.provider));
    if (!provider) throw new HttpError(400, 'weather_provider_unknown', { provider: String(b.provider) });
    const typed = typeof b.apiKey === 'string' ? b.apiKey.trim() : '';
    const apiKey = typed || (provider.id === saved.provider ? saved.apiKey : '');
    const place = hubLocation(db) ?? { name: 'Greenwich', latitude: 51.48, longitude: 0 };
    try {
      if (provider.key === 'required' && !apiKey) throw new WeatherError(`${provider.name} needs an API key`, { key: 'weather_key_required', vars: { service: provider.name } });
      const now = snapshotAt(await provider.fetch({ latitude: place.latitude, longitude: place.longitude, apiKey }));
      return { ok: true, provider: provider.name, place: place.name, temperature: now.temperature, error: null };
    } catch (err) {
      recordServiceError(db, err, { action: 'weather_test', service: 'weather' });
      return { ok: false, provider: provider.name, place: place.name, temperature: null, ...weatherFailure(requestLang(req, db), err) };
    }
  });

  /** Forget the key, e.g. when switching to a source that needs none. */
  app.delete('/api/settings/weather/key', async () => {
    setSetting(db, 'weather.apiKey', '');
    return { ok: true };
  });

  /** What a new weather report starts with (Settings > Photo sources > Weather report). */
  app.get('/api/settings/weather-report', async () => reportDefaults(db));
  app.put<{ Body: Record<string, unknown> }>('/api/settings/weather-report', async (req) => saveReportDefaults(db, req.body));

  /**
   * A weather report as it would look with these settings, not saved, small enough to redraw while
   * editing. For a collection that exists (`collectionId`) it takes that Canvas's shape and place.
   */
  app.post<{ Body: { config?: Record<string, unknown>; collectionId?: number } }>('/api/weather/report-preview', async (req, reply) => {
    const id = req.body?.collectionId;
    const col = id ? getCollection(db, id) : null;
    if (col && col.type !== 'weather') throw new HttpError(400, 'collection_type_invalid');
    return reply.header('content-type', 'image/png').send(await buildReport(ctx, col, cleanReportConfig(req.body?.config ?? col?.config), 700));
  });

  /** The weather at the hub's location right now, to check that the chosen source works. */
  app.get('/api/weather', async (req) => {
    const place = hubLocation(db);
    if (!place) return { place: null, weather: null, error: null };
    try {
      return { place, weather: await fetchSnapshot(place, weatherConfig(db)), error: null };
    } catch (err) {
      recordServiceError(db, err, { action: 'weather_check', service: 'weather' });
      return { place, weather: null, ...weatherFailure(requestLang(req, db), err) };
    }
  });

  /**
   * The weather part of the photo label as a Canvas would get it now, for the preview next to
   * the label options. Same text as the render: the Canvas's location (else the hub's), the hub's language.
   */
  app.post<{ Body: { frameId?: number; weather?: unknown } }>('/api/weather/label', async (req) => {
    const b = req.body ?? {};
    const frame = getFrame(db, Number(b.frameId));
    const place = frameLocation(db, frame);
    const label = cleanWeatherLabel(b.weather);
    if (!place || !label) return { place, text: null, error: null };
    try {
      return { place, text: await weatherLabelText(db, place, label, hubLang(db)), error: null };
    } catch (err) {
      recordServiceError(db, err, { action: 'weather_preview', frameId: frame.id, service: 'weather' });
      return { place, text: null, ...weatherFailure(requestLang(req, db), err) };
    }
  });
}
