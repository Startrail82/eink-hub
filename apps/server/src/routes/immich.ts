import type { FastifyInstance, FastifyReply } from 'fastify';
import { getSetting, setSetting } from '../db/index.js';
import { apodOwnKey, saveApodKey } from '../lib/apod/settings.js';
import { checkKey } from '../lib/unsplash/client.js';
import { saveUnsplashKey, unsplashKey } from '../lib/unsplash/settings.js';
import { statsEnabled } from '../lib/stats.js';
import { uploadsEnabled } from '../lib/sources/uploads.js';
import { isLang, requestLang } from '../i18n.js';
import { ImmichClient } from '../immich/client.js';
import { addItems, manualCollection, memoriesDay } from '../lib/collections.js';
import { HttpError, configuredExternalUrl, detectLocalUrl, externalUrlSetting, externalUrlSource, immichConfig, immichFor, type Ctx } from '../lib/context.js';
import { displayImage } from '../lib/display.js';
import { importImmich, searchImmich, slimAsset, type ImmichSearch } from '../lib/sources/immich.js';
import { nearestPlace, searchPlaces } from '../lib/geo.js';
import { hubLocation, parsePlace, setHubLocation } from '../lib/location.js';
import { aiConfig, aiConfigured } from '../lib/ai/settings.js';
import { errorBody } from '../lib/errors.js';
import { alertSettings } from '../lib/battery-alert.js';
import { recordServiceError } from '../lib/servicelog.js';

async function pipeImage(reply: FastifyReply, res: Response) {
  return reply
    .header('content-type', res.headers.get('content-type') ?? 'image/jpeg')
    .header('cache-control', 'private, max-age=604800')
    .send(Buffer.from(await res.arrayBuffer()));
}

export function immichRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  app.get('/api/immich/status', async (req) => {
    const { url, apiKey } = immichConfig(db);
    if (!url || !apiKey) return { configured: false };
    try {
      const c = immichFor(db);
      const [user, version] = await Promise.all([c.me(), c.version().catch(() => null)]);
      return { configured: true, ok: true, user: { name: user.name, email: user.email }, version };
    } catch (err) {
      recordServiceError(db, err, { action: 'request', context: 'GET /api/immich/status' });
      return { configured: true, ok: false, ...errorBody(requestLang(req, db), err) };
    }
  });

  app.get('/api/immich/albums', async () =>
    (await immichFor(db).albums())
      .filter((a) => a.assetCount > 0)
      .map((a) => ({ id: a.id, name: a.albumName, count: a.assetCount, thumbAssetId: a.albumThumbnailAssetId }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  app.get('/api/immich/people', async () =>
    (await immichFor(db).people()).map((p) => ({ id: p.id, name: p.name })).sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name)),
  );

  /** For the location pickers: places from the offline list (no Immich and no internet needed). */
  app.get<{ Querystring: { q?: string } }>('/api/places', async (req) => searchPlaces(String(req.query.q ?? '').slice(0, 100)));

  /** The listed place nearest to coordinates typed by hand or given by the browser, or null. */
  app.get<{ Querystring: { lat?: string; lon?: string } }>('/api/places/reverse', async (req) => {
    const place = parsePlace({ latitude: req.query.lat, longitude: req.query.lon });
    return nearestPlace(place!.latitude, place!.longitude);
  });

  app.get<{ Params: { id: string } }>('/api/immich/people/:id/thumbnail', async (req, reply) =>
    pipeImage(reply, await immichFor(db).personThumbnail(req.params.id)),
  );

  app.get<{ Params: { id: string }; Querystring: { size?: 'thumbnail' | 'preview' } }>('/api/immich/assets/:id/thumbnail', async (req, reply) =>
    pipeImage(reply, await immichFor(db).thumbnail(req.params.id, req.query.size === 'preview' ? 'preview' : 'thumbnail')),
  );

  /** The same as `GET /api/sources/immich/items`, kept for existing clients. */
  app.post<{ Body: ImmichSearch }>('/api/immich/search', async (req) => searchImmich(ctx, req.body ?? {}));

  app.get('/api/immich/memories', async () =>
    (await immichFor(db).memories(memoriesDay())).map((m) => ({
      id: m.id,
      year: m.data?.year,
      assets: m.assets.filter((a) => a.type === 'IMAGE').map(slimAsset),
    })),
  );

  /** The same as `POST /api/sources/immich/import`, kept for existing clients. */
  app.post<{ Body: { assetIds: string[]; collectionId?: number; frameId?: number; fit?: 'cover' | 'contain' | 'blur'; bg?: string } }>(
    '/api/immich/import',
    async (req) => {
      const assetIds = req.body.assetIds ?? [];
      if (!assetIds.length) throw new HttpError(400, 'no_photos_selected');
      if (req.body.collectionId) manualCollection(db, req.body.collectionId);
      const ids = await importImmich(ctx, assetIds);
      if (req.body.collectionId) addItems(db, req.body.collectionId, ids);
      let display;
      if (req.body.frameId) display = await displayImage(ctx, req.body.frameId, ids[0], { fit: req.body.fit, bg: req.body.bg });
      return { imageIds: ids, display };
    },
  );

  // --- Settings ---------------------------------------------------------------------------
  app.get('/api/settings', async (req) => {
    const { url, apiKey } = immichConfig(db);
    const detected = detectLocalUrl(db, req);
    const alerts = alertSettings(db);
    return {
      immichUrl: url,
      immichApiKeySet: !!apiKey,
      localUrl: detected.url,
      localUrlSource: detected.source,
      // Only what is configured, so saving the form doesn't freeze the detected address.
      externalUrl: configuredExternalUrl(db),
      externalUrlEffective: externalUrlSetting(db),
      externalUrlSource: externalUrlSource(db),
      language: getSetting(db, 'language') ?? null,
      location: hubLocation(db),
      // The country of the location, or the one chosen before locations existed.
      homeCountry: getSetting(db, 'homeCountry') ?? '',
      defaultFit: getSetting(db, 'defaultFit') ?? 'cover',
      statsEnabled: statsEnabled(db),
      // Everyone may read them: the push toggle in the account menu shows the level the alert fires at.
      batteryAlerts: alerts.enabled,
      batteryAlertThreshold: alerts.threshold,
      // Everyone may read it, to offer uploading or not.
      uploadsEnabled: uploadsEnabled(db),
      // Whether an AI image service is set up: everyone may read it, to offer AI collections.
      aiConfigured: aiConfigured(aiConfig(db)),
      // Which service it is, so the collection form can show the fields that service has (GET /api/settings/ai is admin-only).
      aiProvider: aiConfig(db).provider,
      // Whether a NASA API key of its own is saved for the picture of the day (else DEMO_KEY).
      apodApiKeySet: !!apodOwnKey(db),
      // Whether an Unsplash Access Key is saved: everyone may read it, to offer Unsplash collections.
      unsplashAccessKeySet: !!unsplashKey(db),
    };
  });

  app.put<{ Body: { immichUrl?: string; immichApiKey?: string; localUrl?: string; externalUrl?: string; defaultFit?: string; language?: string; location?: unknown; statsEnabled?: boolean; uploadsEnabled?: boolean; apodApiKey?: string; unsplashAccessKey?: string } }>('/api/settings', async (req) => {
    const b = req.body ?? {};
    if (isLang(b.language)) setSetting(db, 'language', b.language);
    if (b.location !== undefined) setHubLocation(db, parsePlace(b.location));
    if (b.immichUrl !== undefined) setSetting(db, 'immich.url', b.immichUrl.trim());
    if (b.immichApiKey) setSetting(db, 'immich.apiKey', b.immichApiKey.trim());
    if (b.externalUrl !== undefined) setSetting(db, 'externalUrl', b.externalUrl.trim().replace(/\/+$/, ''));
    if (b.localUrl !== undefined) setSetting(db, 'localUrl', b.localUrl.trim().replace(/\/+$/, ''));
    if (typeof b.statsEnabled === 'boolean') setSetting(db, 'statsEnabled', b.statsEnabled ? '1' : '0');
    if (typeof b.uploadsEnabled === 'boolean') setSetting(db, 'uploadsEnabled', b.uploadsEnabled ? '1' : '0');
    if (b.defaultFit) setSetting(db, 'defaultFit', b.defaultFit);
    if (typeof b.apodApiKey === 'string' && b.apodApiKey.trim()) saveApodKey(db, b.apodApiKey);
    if (typeof b.unsplashAccessKey === 'string' && b.unsplashAccessKey.trim()) saveUnsplashKey(db, b.unsplashAccessKey);
    return { ok: true };
  });

  /** Forget the NASA API key: the picture of the day goes back to NASA's shared DEMO_KEY. */
  app.delete('/api/settings/apod/key', async () => {
    saveApodKey(db, '');
    return { ok: true };
  });

  /** Forget the Unsplash Access Key: Unsplash collections stop getting new photos. */
  app.delete('/api/settings/unsplash/key', async () => {
    saveUnsplashKey(db, '');
    return { ok: true };
  });

  /** Check an Unsplash Access Key: the one typed, else the one saved. */
  app.post<{ Body: { accessKey?: string } }>('/api/settings/unsplash/test', async (req) => {
    const key = req.body?.accessKey?.trim() || unsplashKey(db);
    if (!key) throw new HttpError(400, 'unsplash_no_key');
    try {
      await checkKey(key);
      return { ok: true };
    } catch (err) {
      recordServiceError(db, err, { action: 'unsplash_test' });
      return { ok: false, ...errorBody(requestLang(req, db), err) };
    }
  });

  /** Disconnect Immich. Stored as empty (not deleted) so IMMICH_URL / IMMICH_API_KEY from the env don't come back. */
  app.delete('/api/settings/immich', async () => {
    setSetting(db, 'immich.url', '');
    setSetting(db, 'immich.apiKey', '');
    return { ok: true };
  });

  app.post<{ Body: { url: string; apiKey?: string } }>('/api/settings/immich/test', async (req) => {
    const apiKey = req.body.apiKey || immichConfig(db).apiKey;
    try {
      const me = await new ImmichClient(req.body.url, apiKey).me();
      return { ok: true, user: me.name || me.email };
    } catch (err) {
      recordServiceError(db, err, { action: 'immich_test' });
      return { ok: false, ...errorBody(requestLang(req, db), err) };
    }
  });
}
