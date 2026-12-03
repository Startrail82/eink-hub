import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-service-errors-'));
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema, setSetting } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { badAnswer, errorBody, httpFailure, networkFailure, readStoredError, storeError, userMessage } = await import('../src/lib/errors.js');
const { clearServiceErrors, listServiceErrors, recordServiceError } = await import('../src/lib/servicelog.js');
const { DeviceError } = await import('../src/device/client.js');
const { ImmichError } = await import('../src/immich/client.js');
const { AiError } = await import('../src/lib/ai/providers.js');
const { WeatherError } = await import('../src/lib/weather/index.js');

const db = (ensureDirs(), openDb(config.dbPath));

afterEach(() => {
  vi.unstubAllGlobals();
  clearServiceErrors(db);
});

describe('translated errors', () => {
  it('tells a timeout from no connection, and reads HTTP statuses', () => {
    const timeout = Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    expect(networkFailure('Immich', timeout)).toEqual({ key: 'service_timeout', vars: { service: 'Immich' } });
    expect(networkFailure('Immich', new TypeError('fetch failed'))).toEqual({ key: 'service_unreachable', vars: { service: 'Immich' } });
    expect(httpFailure('Immich', 401).key).toBe('service_auth');
    expect(httpFailure('Immich', 403).key).toBe('service_auth');
    expect(httpFailure('Immich', 404).key).toBe('service_not_found');
    expect(httpFailure('Immich', 503)).toEqual({ key: 'service_http', vars: { service: 'Immich', status: 503 } });
  });

  it('gives the message in the language asked for, and the technical text apart', () => {
    const err = new ImmichError('Immich GET /albums → HTTP 401 {"message":"Invalid API key"}', 401, httpFailure('Immich', 401));
    expect(errorBody('es', err)).toEqual({ error: 'Immich rechazó la clave o el inicio de sesión', detail: err.message });
    expect(errorBody('en', err).error).toBe('Immich refused the key or the sign-in');
    // Without a key there is nothing to translate: the text is the message, with no detail.
    expect(errorBody('es', new AiError('something odd'))).toEqual({ error: 'something odd' });
    expect(userMessage('de', new WeatherError('Open-Meteo answered 503', httpFailure('Open-Meteo', 503)))).toBe('Open-Meteo hat mit einem Fehler geantwortet (503)');
  });

  it('stores a failure so it is translated when read, and still reads old plain text', () => {
    const stored = storeError(new AiError('No items found in the feed', { key: 'ai_feed_empty' }));
    expect(readStoredError('es', stored)).toEqual({ error: 'El feed no tiene ningún elemento', detail: 'No items found in the feed' });
    expect(readStoredError('fr', stored)?.error).toBe('Le flux ne contient aucun élément');
    expect(readStoredError('es', 'Immich unreachable: fetch failed')).toEqual({ error: 'Immich unreachable: fetch failed' });
    expect(readStoredError('es', '{not json')).toEqual({ error: '{not json' });
    expect(readStoredError('es', null)).toBeNull();
    // A key a later version dropped falls back to the technical text.
    expect(readStoredError('es', JSON.stringify({ key: 'gone_key', vars: {}, detail: 'raw text' }))).toEqual({ error: 'raw text' });
  });

  it('a SwitchBot answer that is not JSON is a readable failure', () => {
    expect(badAnswer('SwitchBot')).toEqual({ key: 'service_bad_answer', vars: { service: 'SwitchBot' } });
  });
});

describe('service error log', () => {
  const t0 = Date.UTC(2026, 11, 1, 12);
  const weatherDown = () => new WeatherError('Open-Meteo answered 503', httpFailure('Open-Meteo', 503));

  it('groups the same failure within a day, with a count and the first and last time', () => {
    recordServiceError(db, weatherDown(), { action: 'weather_check' }, t0);
    recordServiceError(db, weatherDown(), { action: 'weather_check' }, t0 + 60_000);
    recordServiceError(db, weatherDown(), { action: 'weather_check' }, t0 + 120_000);
    const [e, ...rest] = listServiceErrors(db, 'es');
    expect(rest).toEqual([]);
    expect(e).toMatchObject({ service: 'weather', action: 'weather_check', count: 3, firstAt: t0, lastAt: t0 + 120_000, message: 'Open-Meteo respondió con un error (503)', detail: 'Open-Meteo answered 503' });
  });

  it('keeps different failures, actions and days apart', () => {
    recordServiceError(db, weatherDown(), { action: 'weather_check' }, t0);
    recordServiceError(db, weatherDown(), { action: 'weather_test' }, t0);
    recordServiceError(db, new WeatherError('no answer', networkFailure('Open-Meteo', new Error('x'))), { action: 'weather_check' }, t0);
    recordServiceError(db, weatherDown(), { action: 'weather_check' }, t0 + 25 * 3600_000);
    expect(listServiceErrors(db, 'en')).toHaveLength(4);
  });

  it('skips a Canvas that is asleep and errors that name no service', () => {
    recordServiceError(db, new DeviceError('Frame http://x unreachable', true), { action: 'schedule' }, t0);
    recordServiceError(db, new Error('a bug'), { action: 'schedule' }, t0);
    expect(listServiceErrors(db, 'en')).toEqual([]);
    // An unreachable vendor cloud is a real failure, and a plain error counts when the caller names the service.
    recordServiceError(db, new DeviceError('SwitchBot cloud unreachable', true, undefined, { service: 'switchbot', t: networkFailure('SwitchBot', new Error()) }), { action: 'status' }, t0);
    recordServiceError(db, new Error('sharp failed'), { action: 'ai_generation', service: 'ai' }, t0);
    expect(listServiceErrors(db, 'en').map((e) => e.service).sort()).toEqual(['ai', 'switchbot']);
  });

  it('forgets failures older than 30 days and filters by service', () => {
    recordServiceError(db, weatherDown(), { action: 'weather_check' }, t0);
    recordServiceError(db, new ImmichError('down', undefined, networkFailure('Immich', new Error())), { action: 'collection_sync' }, t0 + 31 * 24 * 3600_000);
    const all = listServiceErrors(db, 'en');
    expect(all.map((e) => e.service)).toEqual(['immich']);
    expect(listServiceErrors(db, 'en', { service: 'weather' })).toEqual([]);
  });

  it('names the Canvas and collection it was about', () => {
    const frame = db
      .insert(schema.frames)
      .values({ name: 'Salón', host: '10.0.0.9', upstreamToken: 'tok-service-errors', createdAt: t0 })
      .returning()
      .get();
    recordServiceError(db, weatherDown(), { action: 'photo_label', frameId: frame.id }, t0);
    expect(listServiceErrors(db, 'en')[0]).toMatchObject({ frameId: frame.id, frameName: 'Salón', collectionName: null });
  });
});

describe('API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  beforeAll(async () => {
    app = (await buildApp(db, { logger: false })).app;
    setSetting(db, 'immich.url', 'http://immich.test');
    setSetting(db, 'immich.apiKey', 'secret');
  });
  afterAll(() => app.close());

  const refused = () => vi.stubGlobal('fetch', async () => new Response('{"message":"Invalid API key"}', { status: 401 }));

  it('answers an Immich failure in the user’s language, with the detail, and logs it', async () => {
    refused();
    const res = await app.inject({ url: '/api/immich/albums', headers: { 'x-hub-lang': 'es' } });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ error: 'Immich rechazó la clave o el inicio de sesión', detail: expect.stringContaining('HTTP 401') });
    const log = (await app.inject({ url: '/api/logs/services', headers: { 'x-hub-lang': 'en' } })).json();
    expect(log).toMatchObject([{ service: 'immich', action: 'request', context: 'GET /api/immich/albums', message: 'Immich refused the key or the sign-in', count: 1 }]);
    const file = await app.inject({ url: '/api/logs/services/download?service=immich', headers: { 'x-hub-lang': 'es' } });
    expect(file.headers['content-disposition']).toMatch(/^attachment; filename="eink-hub-service-errors-/);
    // In English whatever the UI's language, with the version, the message and the technical text.
    expect(file.body).toMatch(/^E-Ink Hub v\S+ · Service errors · /);
    expect(file.body).toContain('immich request [GET /api/immich/albums]: Immich refused the key or the sign-in\n    Immich GET /albums');
    expect((await app.inject({ url: '/api/logs/services/download?service=weather' })).body).toContain('(none)');
    expect((await app.inject({ method: 'DELETE', url: '/api/logs/services' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/logs/services' })).json()).toEqual([]);
  });

  it('keeps a collection’s sync failure and translates it for each reader', async () => {
    refused();
    const created = await app.inject({ method: 'POST', url: '/api/collections', headers: { 'x-hub-lang': 'es' }, payload: { name: 'Viaje', type: 'immich_album', config: { albumId: 'a1' } } });
    expect(created.json()).toMatchObject({ syncError: 'Immich rechazó la clave o el inicio de sesión', syncErrorDetail: expect.stringContaining('HTTP 401') });
    const list = (await app.inject({ url: '/api/collections', headers: { 'x-hub-lang': 'it' } })).json() as { name: string; syncError: string }[];
    expect(list.find((c) => c.name === 'Viaje')?.syncError).toBe('Immich ha rifiutato la chiave o l’accesso');
    expect((await app.inject({ url: '/api/logs/services' })).json()).toMatchObject([{ action: 'collection_sync', collectionName: 'Viaje' }]);
  });

  it('translates the reason of an invalid AI collection', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/collections', headers: { 'x-hub-lang': 'es' }, payload: { name: 'IA', type: 'ai', config: { source: 'prompt', prompt: ' ' } } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('Configuración no válida de la colección de IA: Falta el prompt');
  });
});
