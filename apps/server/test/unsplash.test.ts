import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The data directory is read when config loads, so it has to be set before the imports run.
vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.TMPDIR ?? '/tmp'}/eink-unsplash-test-${process.pid}`;
  process.env.AUTH_DISABLED = 'true';
});

import { buildApp } from '../src/app.js';
import { ensureDirs } from '../src/config.js';
import { getSetting, openDb, schema, setSetting } from '../src/db/index.js';
import type { Collection } from '../src/db/schema.js';
import { API_URL, plateText, refOf, sizedUrl, type UnsplashPhoto } from '../src/lib/unsplash/client.js';
import { checkUnsplashConfig, photosIn, refreshUnsplash, RETRY_MS, unsplashConfig, unsplashIsDue } from '../src/lib/unsplash/source.js';
import { uploadsOnly } from '../src/lib/sources/uploads.js';

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const log = { warn: () => {}, info: () => {}, error: () => {}, debug: () => {} } as never;

const photo = (id: string, over: Partial<UnsplashPhoto> = {}): UnsplashPhoto => ({
  id,
  description: null,
  alt_description: `a calm lake ${id}`,
  urls: { raw: `https://images.unsplash.com/photo-${id}?ixid=abc&ixlib=rb-4.1.0` },
  links: { html: `https://unsplash.com/photos/${id}`, download_location: `${API_URL}/photos/${id}/download?ixid=abc` },
  user: { name: 'Jane Doe', username: 'janedoe' },
  location: { name: 'Lake Bled, Slovenia' },
  ...over,
});

let jpg: Buffer;
let db: ReturnType<typeof openDb>;
const calls: { url: string; auth: string | null }[] = [];

/** Unsplash as the tests want it: `random` answers /photos/random, topics resolve to `topic-<slug>`, every photo is a small JPEG. */
function unsplash(
  random: (params: URLSearchParams) => Response | unknown,
  o: { download?: (url: string) => Response; topicPhotos?: (params: URLSearchParams) => unknown } = {},
) {
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get('authorization');
    calls.push({ url: u, auth });
    const url = new URL(u);
    if (u.startsWith(`${API_URL}/photos/random`)) {
      const r = random(url.searchParams);
      return r instanceof Response ? r : jsonRes(r);
    }
    const last = url.pathname.split('/').pop()!;
    if (/^\/topics\/[^/]+\/photos$/.test(url.pathname)) return jsonRes(o.topicPhotos?.(url.searchParams) ?? []);
    if (u.startsWith(`${API_URL}/topics/`)) return last.startsWith('missing') ? jsonRes({ errors: ["Couldn't find Topic"] }, 404) : jsonRes({ id: `topic-${last}`, slug: last, total_photos: 90 });
    if (u.startsWith(`${API_URL}/collections/`)) return last.startsWith('missing') ? jsonRes({ errors: ["Couldn't find Collection"] }, 404) : jsonRes({ id: last });
    if (u.startsWith(`${API_URL}/topics`)) return jsonRes([]);
    if (/\/photos\/[^/]+\/download/.test(url.pathname)) return o.download?.(u) ?? jsonRes({ url: 'x' });
    return new Response(new Uint8Array(jpg), { headers: { 'content-type': 'image/jpeg' } });
  });
}
const randomCalls = () => calls.filter((c) => c.url.startsWith(`${API_URL}/photos/random`)).map((c) => new URL(c.url).searchParams);
const downloadCalls = () => calls.filter((c) => /\/download\?/.test(c.url));
const photoCalls = () => calls.filter((c) => c.url.startsWith('https://images.unsplash.com/'));

const addCollection = (config: Record<string, unknown> = {}) =>
  db.insert(schema.collections).values({ name: 'Unsplash', type: 'unsplash', config, createdAt: Date.now() }).returning().get();
const reload = (id: number) => db.select().from(schema.collections).all().find((c) => c.id === id)!;
const pictures = (id: number) =>
  db
    .select({ img: schema.images })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(eq(schema.collectionItems.collectionId, id))
    .all()
    .map((r) => r.img);

beforeAll(async () => {
  ensureDirs();
  db = openDb(path.join(os.tmpdir(), `eink-unsplash-${process.pid}.db`));
  jpg = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#246' } }).jpeg().toBuffer();
  return () => fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  calls.length = 0;
  setSetting(db, 'language', 'en');
  setSetting(db, 'unsplash.accessKey', 'my-key');
});

describe('the Unsplash client', () => {
  it('reads a topic or collection from a pasted address, and keeps search words as they are', () => {
    expect(refOf('topic', 'https://unsplash.com/t/nature')).toEqual({ mode: 'topic', ref: 'nature' });
    expect(refOf('topic', 'https://unsplash.com/es/t/wallpapers?x=1')).toEqual({ mode: 'topic', ref: 'wallpapers' });
    expect(refOf('topic', ' travel ')).toEqual({ mode: 'topic', ref: 'travel' });
    expect(refOf('collection', 'https://unsplash.com/collections/1580860/ocean')).toEqual({ mode: 'collection', ref: '1580860' });
    expect(refOf('collection', '1580860')).toEqual({ mode: 'collection', ref: '1580860' });
    expect(refOf('search', ' misty forest ')).toEqual({ mode: 'search', ref: 'misty forest' });
  });

  it('takes an address for what it is, whatever the mode chosen', () => {
    expect(refOf('collection', 'https://unsplash.com/es/t/illustration-food-drink')).toEqual({ mode: 'topic', ref: 'illustration-food-drink' });
    expect(refOf('topic', 'https://unsplash.com/pt-br/collections/1580860/ocean')).toEqual({ mode: 'collection', ref: '1580860' });
    expect(refOf('search', 'https://unsplash.com/t/nature')).toEqual({ mode: 'topic', ref: 'nature' });
  });

  it('asks the image service for a JPEG no larger than the panel', () => {
    const u = new URL(sizedUrl('https://images.unsplash.com/photo-1?ixid=abc', 1600));
    expect(u.searchParams.get('ixid')).toBe('abc');
    expect(Object.fromEntries(['w', 'h', 'fit', 'fm'].map((k) => [k, u.searchParams.get(k)]))).toEqual({ w: '1600', h: '1600', fit: 'max', fm: 'jpg' });
  });

  it('credits the photographer in the hub’s language, with the description as the title and the place as the text', () => {
    expect(plateText(photo('a'), 'en')).toEqual({ title: 'A calm lake a', description: 'Lake Bled, Slovenia', credit: 'Photo by Jane Doe (@janedoe) on Unsplash' });
    expect(plateText(photo('a', { description: 'Morning', location: null }), 'es')).toEqual({ title: 'Morning', description: '', credit: 'Foto de Jane Doe (@janedoe) en Unsplash' });
    expect(plateText(photo('a', { user: { username: 'solo' } }), 'en').credit).toBe('Photo by solo on Unsplash');
  });
});

describe('Unsplash collection settings', () => {
  it('has defaults for anything missing', () => {
    expect(unsplashConfig({ config: {} })).toEqual({ mode: 'search', value: '', orientation: 'any', batch: 10, keep: 30 });
    expect(unsplashConfig({ config: { mode: 'topic', value: ' nature ', orientation: 'portrait', batch: 30, keep: 0 } })).toEqual({
      mode: 'topic',
      value: 'nature',
      orientation: 'portrait',
      batch: 30,
      keep: 0,
    });
  });

  it('rejects settings that could never work', () => {
    expect(() => checkUnsplashConfig({ mode: 'search', value: '' })).not.toThrow();
    expect(() => checkUnsplashConfig({ mode: 'topic', value: 'https://unsplash.com/t/nature', orientation: 'any', batch: 5, keep: 10 })).not.toThrow();
    for (const bad of [{ mode: 'album' }, { mode: 'topic', value: '' }, { mode: 'collection' }, { orientation: 'square' }, { orientation: 'auto' }, { batch: 0 }, { batch: 31 }, { keep: -1 }, { value: 3 }]) {
      expect(() => checkUnsplashConfig(bad), JSON.stringify(bad)).toThrow(/Unsplash/);
    }
  });
});

describe('filling an Unsplash collection', () => {
  it('asks for a batch of a search with the key, saves each photo with its credit and counts its download', async () => {
    unsplash(() => [photo('p1'), photo('p2')]);
    const c = addCollection({ mode: 'search', value: 'lake', orientation: 'landscape', batch: 2 });
    await refreshUnsplash({ db, log }, c);
    const [q] = randomCalls();
    expect(Object.fromEntries(q)).toEqual({ count: '2', query: 'lake', orientation: 'landscape' });
    expect(calls.filter((x) => x.url.startsWith(API_URL)).every((x) => x.auth === 'Client-ID my-key')).toBe(true);
    // The photos themselves need no key.
    expect(photoCalls().every((x) => x.auth === null)).toBe(true);
    const imgs = pictures(c.id);
    expect(imgs.map((i) => i.originalName).sort()).toEqual(['unsplash-p1.jpg', 'unsplash-p2.jpg']);
    expect(imgs[0]).toMatchObject({ title: expect.stringMatching(/^A calm lake/), description: 'Lake Bled, Slovenia', credit: 'Photo by Jane Doe (@janedoe) on Unsplash' });
    // Unsplash gives no date of taking: no date, so a date label shows nothing instead of today.
    expect(imgs[0].takenAt).toBeNull();
    expect(downloadCalls().map((x) => x.url)).toEqual([`${API_URL}/photos/p1/download?ixid=abc`, `${API_URL}/photos/p2/download?ixid=abc`]);
    expect(reload(c.id)).toMatchObject({ syncError: null, itemCount: 2 });
    expect(reload(c.id).lastSync).toBeGreaterThan(0);
    // They are the collection's, not uploads.
    expect(db.select().from(schema.images).where(uploadsOnly(db)).all().some((i) => i.originalName?.startsWith('unsplash-'))).toBe(false);
  });

  it('asks a topic by its id and a collection by its id', async () => {
    unsplash(() => [photo('t1')]);
    await refreshUnsplash({ db, log }, addCollection({ mode: 'topic', value: 'https://unsplash.com/t/nature', orientation: 'any' }));
    await refreshUnsplash({ db, log }, addCollection({ mode: 'collection', value: 'https://unsplash.com/collections/1580860/ocean', orientation: 'any' }));
    const [topic, collection] = randomCalls();
    expect(calls.some((x) => x.url === `${API_URL}/topics/nature`)).toBe(true);
    expect(Object.fromEntries(topic)).toEqual({ count: '10', topics: 'topic-nature' });
    expect(Object.fromEntries(collection)).toEqual({ count: '10', collections: '1580860' });
    // The collection is checked first: Unsplash answers one it doesn't know with random photos.
    expect(calls.some((x) => x.url === `${API_URL}/collections/1580860`)).toBe(true);
  });

  it('asks for a topic when its address is given in collection mode', async () => {
    unsplash(() => [photo('m1')]);
    await refreshUnsplash({ db, log }, addCollection({ mode: 'collection', value: 'https://unsplash.com/es/t/food-drink', orientation: 'any' }));
    expect(Object.fromEntries(randomCalls()[0])).toEqual({ count: '10', topics: 'topic-food-drink' });
    expect(calls.some((x) => x.url.startsWith(`${API_URL}/collections/`))).toBe(false);
  });

  it('looks up a topic once, not on every sync', async () => {
    unsplash(() => [photo(`once-${Math.random()}`)]);
    const c = addCollection({ mode: 'topic', value: 'once-topic', orientation: 'any' });
    await refreshUnsplash({ db, log }, c);
    await refreshUnsplash({ db, log }, reload(c.id));
    expect(calls.filter((x) => x.url.startsWith(`${API_URL}/topics/`))).toHaveLength(1);
    expect(randomCalls()).toHaveLength(2);
  });

  it('says which topic or collection Unsplash does not have, and asks for no photos', async () => {
    unsplash(() => [photo('never')]);
    const t = addCollection({ mode: 'topic', value: 'https://unsplash.com/es/t/missing-topic' });
    const k = addCollection({ mode: 'collection', value: 'missing-42' });
    await refreshUnsplash({ db, log }, t);
    await refreshUnsplash({ db, log }, k);
    expect(randomCalls()).toHaveLength(0);
    expect(JSON.parse(reload(t.id).syncError!)).toMatchObject({ key: 'unsplash_topic_not_found', vars: { name: 'missing-topic' } });
    expect(JSON.parse(reload(k.id).syncError!)).toMatchObject({ key: 'unsplash_collection_not_found', vars: { name: 'missing-42' } });
  });

  it('lists an illustration topic, which /photos/random leaves out, from a page within its count', async () => {
    unsplash(() => jsonRes({ errors: ['No photos found.'] }, 404), { topicPhotos: () => ['i1', 'i2', 'i3'].map((id) => photo(id)) });
    const c = addCollection({ mode: 'topic', value: 'https://unsplash.com/es/t/illustration-food-drink', orientation: 'landscape', batch: 2 });
    await refreshUnsplash({ db, log }, c);
    expect(randomCalls()[0].get('topics')).toBe('topic-illustration-food-drink');
    const listed = calls.filter((x) => x.url.includes('/topics/topic-illustration-food-drink/photos')).map((x) => new URL(x.url).searchParams);
    expect(listed).toHaveLength(1);
    expect(listed[0].get('per_page')).toBe('30');
    expect(listed[0].get('orientation')).toBe('landscape');
    expect(Number(listed[0].get('page'))).toBeGreaterThanOrEqual(1);
    expect(Number(listed[0].get('page'))).toBeLessThanOrEqual(3); // 90 pictures, 30 a page
    expect(reload(c.id).syncError).toBeNull();
    expect(photosIn(db, c.id).size).toBe(2);
  });

  it('says so when a topic has no pictures at all, going back to the first page first', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    unsplash(() => jsonRes({ errors: ['No photos found.'] }, 404));
    const c = addCollection({ mode: 'topic', value: 'empty-topic' });
    await refreshUnsplash({ db, log }, c);
    const pages = calls.filter((x) => x.url.includes('/topics/topic-empty-topic/photos')).map((x) => new URL(x.url).searchParams.get('page'));
    expect(pages).toEqual(['3', '1']);
    expect(JSON.parse(reload(c.id).syncError!)).toMatchObject({ key: 'unsplash_no_photos', vars: { name: 'empty-topic' } });
  });

  it('does not list anything for a search with no photos', async () => {
    unsplash(() => jsonRes({ errors: ['No photos found.'] }, 404));
    const c = addCollection({ mode: 'search', value: 'zzqx' });
    await refreshUnsplash({ db, log }, c);
    expect(calls.filter((x) => x.url.includes('/photos?'))).toHaveLength(0);
    expect(JSON.parse(reload(c.id).syncError!)).toMatchObject({ key: 'unsplash_no_photos', vars: { name: 'zzqx' } });
  });

  it('takes the size of the Canvas showing the collection, and not its orientation', async () => {
    unsplash(() => [photo('o1')]);
    const c = addCollection({ mode: 'search', value: 'sea' });
    const frame = db
      .insert(schema.frames)
      .values({ name: 'Wall', host: 'h', upstreamToken: `unsplash-${c.id}`, mode: 'push', orientation: 'portrait', width: 1200, height: 1600, createdAt: 1 } as never)
      .returning()
      .get();
    db.insert(schema.assignments).values({ frameId: frame.id, collectionId: c.id }).run();
    await refreshUnsplash({ db, log }, c);
    expect(randomCalls()[0].has('orientation')).toBe(false);
    expect(new URL(photoCalls()[0].url).searchParams.get('w')).toBe('1600');
  });

  it('asks for any orientation by default', async () => {
    unsplash(() => [photo('n1')]);
    await refreshUnsplash({ db, log }, addCollection({ mode: 'search', value: 'sea' }));
    expect(randomCalls()[0].has('orientation')).toBe(false);
  });

  it('skips photos it already holds, and drops the oldest beyond keep', async () => {
    let batch = [photo('k1'), photo('k2')];
    unsplash(() => batch);
    const c = addCollection({ mode: 'search', value: 'x', keep: 3 });
    await refreshUnsplash({ db, log }, c);
    batch = [photo('k2'), photo('k3'), photo('k4')];
    calls.length = 0;
    await refreshUnsplash({ db, log }, reload(c.id));
    // k2 is not downloaded again, nor counted again.
    expect(photoCalls()).toHaveLength(2);
    expect(downloadCalls()).toHaveLength(2);
    expect([...photosIn(db, c.id)].sort()).toEqual(['k2', 'k3', 'k4']);
  });

  it('keeps a photo whose download could not be counted', async () => {
    unsplash(() => [photo('d1')], { download: () => new Response('no', { status: 500 }) });
    const c = addCollection({ mode: 'search', value: 'x' });
    await refreshUnsplash({ db, log }, c);
    expect(pictures(c.id)).toHaveLength(1);
    expect(reload(c.id).syncError).toBeNull();
  });

  it('stores a readable error when the key is out of calls, and waits before trying again', async () => {
    unsplash(() => new Response('Rate Limit Exceeded', { status: 403 }));
    const c = addCollection({ mode: 'search', value: 'x' });
    const now = new Date();
    await refreshUnsplash({ db, log }, c, now);
    const after = reload(c.id);
    expect(JSON.parse(after.syncError!)).toMatchObject({ key: 'unsplash_rate_limited' });
    expect(unsplashIsDue(after, new Date(now.getTime() + 60_000))).toBe(false);
    expect(unsplashIsDue(after, new Date(now.getTime() + RETRY_MS + 1))).toBe(true);
  });

  it('reads a wrong key as a rejected key', async () => {
    unsplash(() => jsonRes({ errors: ['OAuth error: The access token is invalid'] }, 401));
    const c = addCollection({ mode: 'search', value: 'x' });
    await refreshUnsplash({ db, log }, c);
    expect(JSON.parse(reload(c.id).syncError!)).toMatchObject({ key: 'service_auth', vars: { service: 'Unsplash' } });
  });

  it('says the key is missing without asking Unsplash', async () => {
    unsplash(() => [photo('z')]);
    setSetting(db, 'unsplash.accessKey', '');
    const c = addCollection({ mode: 'search', value: 'x' });
    await refreshUnsplash({ db, log }, c);
    expect(calls).toHaveLength(0);
    expect(JSON.parse(reload(c.id).syncError!)).toMatchObject({ key: 'unsplash_no_key' });
  });

  it('asks for a new batch once a day', () => {
    const c = { id: 99999, lastSync: null } as unknown as Collection;
    expect(unsplashIsDue(c, new Date())).toBe(true);
    const morning = new Date(2026, 11, 9, 9, 0);
    const synced = { ...c, lastSync: morning.getTime() } as Collection;
    expect(unsplashIsDue(synced, new Date(2026, 11, 9, 20, 0))).toBe(false);
    expect(unsplashIsDue(synced, new Date(2026, 11, 10, 9, 0))).toBe(true);
  });
});

describe('the Unsplash Access Key in Settings', () => {
  it('is saved, reported as set without being shown, checked and removed', async () => {
    const { app } = await buildApp(db, { logger: false });
    try {
      setSetting(db, 'unsplash.accessKey', '');
      expect((await app.inject({ url: '/api/settings' })).json().unsplashAccessKeySet).toBe(false);
      await app.inject({ method: 'PUT', url: '/api/settings', payload: { unsplashAccessKey: '  saved-key ' } });
      expect(getSetting(db, 'unsplash.accessKey')).toBe('saved-key');
      const settings = (await app.inject({ url: '/api/settings' })).json();
      expect(settings.unsplashAccessKeySet).toBe(true);
      expect(JSON.stringify(settings)).not.toContain('saved-key');

      unsplash(() => []);
      expect((await app.inject({ method: 'POST', url: '/api/settings/unsplash/test', payload: {} })).json()).toEqual({ ok: true });
      expect(calls[0].auth).toBe('Client-ID saved-key');
      await app.inject({ method: 'POST', url: '/api/settings/unsplash/test', payload: { accessKey: 'typed' } });
      expect(calls[1].auth).toBe('Client-ID typed');

      vi.stubGlobal('fetch', async () => new Response('bad', { status: 401 }));
      const bad = (await app.inject({ method: 'POST', url: '/api/settings/unsplash/test', payload: { accessKey: 'wrong' } })).json();
      expect(bad).toMatchObject({ ok: false, error: expect.stringContaining('Unsplash') });

      await app.inject({ method: 'DELETE', url: '/api/settings/unsplash/key' });
      expect((await app.inject({ url: '/api/settings' })).json().unsplashAccessKeySet).toBe(false);
      expect((await app.inject({ method: 'POST', url: '/api/settings/unsplash/test', payload: {} })).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
