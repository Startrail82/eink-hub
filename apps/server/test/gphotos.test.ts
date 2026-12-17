import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The data directory is read when config loads, so it has to be set before the imports run.
vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.TMPDIR ?? '/tmp'}/eink-gphotos-test-${process.pid}`;
  process.env.AUTH_DISABLED = 'true';
});

import { buildApp } from '../src/app.js';
import { ensureDirs } from '../src/config.js';
import { openDb, schema, setSetting } from '../src/db/index.js';
import { BATCH_URL, extractPhotos, fetchAlbum, isShareUrl, PHOTO_HOST, readAlbumPage } from '../src/lib/gphotos/client.js';
import { checkGPhotosConfig, fits, gphotosIsDue, photoKey, photosIn, refreshGPhotos, SYNC_EVERY_MS, syncDueAlbums } from '../src/lib/gphotos/source.js';
import { uploadsOnly } from '../src/lib/sources/uploads.js';

const log = { warn: () => {}, info: () => {}, error: () => {}, debug: () => {} } as never;
const ALBUM = 'https://photos.app.goo.gl/AbCdEf123';

/** A photo's path on Google's image host: long, as real ones are. */
const photoPath = (n: string) => `pw/AP1GczN${n.padEnd(70, 'x')}`;

/** A photo named with a capital P is upright (portrait); the others are wide. */
const sizeOf = (n: string) => (n.startsWith('P') ? { width: 48, height: 64 } : { width: 64, height: 48 });

/**
 * The album page as Google sends it: the photo addresses inside the page's script data, with size
 * options and the photo's width and height after it (left out with `sizes: false`).
 */
function albumPage(names: string[], sizes = true) {
  const photos = names
    .map((n) => `["${PHOTO_HOST}${photoPath(n)}\\u003dw1920-h1080"${sizes ? `,${sizeOf(n).width * 30},${sizeOf(n).height * 30}` : ',null'}]`)
    .join(',');
  // An avatar of the album's owner, too short to be a photo.
  return `<html><img src="${PHOTO_HOST}a/ACg8ocJ=s64"><script>AF_initDataCallback({data:[${photos}]});</script></html>`;
}

/** A photo as an item of Google's album data: `[id, [url, width, height], takenAt, _, utcOffset]`. */
const item = (n: string, i: number) => [`AF1Qip${n}`, [`${PHOTO_HOST}${photoPath(n)}`, sizeOf(n).width * 30, sizeOf(n).height * 30, null], Date.UTC(2020, 0, 1 + i, 10), 'x', 3600_000];

/**
 * The album page as Google sends it today: its data (`ds:1`) with the first page of photos and the
 * token of the next, and the call the page makes for more.
 */
function dataPage(first: string[], token: string | null) {
  const data = JSON.stringify([null, first.map(item), token, ['AF1QipAlbum', 'Holidays'], null, 0]);
  return (
    `<html><script>AF_initDataCallback({key: 'ds:1', hash: '2', data:${data}, sideChannel: {}});</script>` +
    `<script>var AF_dataServiceRequests = {'ds:1' : {id:'snAcKc',ext: 7.1837398E7 ,request:["AF1QipAlbum",null,null,"the-key"]}};</script></html>`
  );
}

/** Google's answer to the call for more photos: lines after a guard, the page as JSON text inside the `wrb.fr` line. */
const batchAnswer = (photos: string[], token: string | null, offset: number) =>
  `)]}'\n\n123\n${JSON.stringify([['wrb.fr', 'snAcKc', JSON.stringify([null, photos.map((n, i) => item(n, offset + i)), token, null, null, 0]), null, null, null, 'generic']])}\n25\n[["e",4,null,null,1]]\n`;

let db: ReturnType<typeof openDb>;
const calls: string[] = [];

/** Google as the tests want it: the album page with `names`, and a picture for each photo (`videos` are videos). */
function google(
  names: () => string[],
  o: { videos?: string[]; heic?: string[]; page?: () => Response; failPhoto?: string; sizes?: boolean; onPhoto?: () => void; pages?: string[][] } = {},
) {
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    calls.push(u);
    // Paged like Google's own page: the first page in the album page, the others by token (`t1`, `t2`…).
    const token = (n: number) => (o.pages && n < o.pages.length ? `t${n}` : null);
    if (u === ALBUM && o.pages) return new Response(dataPage(o.pages[0], token(1)), { headers: { 'content-type': 'text/html' } });
    if (u.startsWith(BATCH_URL)) {
      const req = JSON.parse(new URLSearchParams(String(init?.body)).get('f.req')!)[0][0];
      const args = JSON.parse(req[1]);
      calls.push(`batch ${req[0]} ${JSON.stringify(args)}`);
      const n = Number(String(args[1]).slice(1));
      const before = o.pages!.slice(0, n).flat().length;
      return new Response(batchAnswer(o.pages![n], token(n + 1), before));
    }
    if (u === ALBUM) return o.page?.() ?? new Response(albumPage(names(), o.sizes ?? true), { headers: { 'content-type': 'text/html' } });
    o.onPhoto?.();
    const [p, size] = u.slice(PHOTO_HOST.length).split('=');
    const name = p.slice('pw/AP1GczN'.length).replace(/x+$/, '');
    if (name === o.failPhoto) return new Response('nope', { status: 500 });
    if (o.videos?.includes(name)) return new Response('video', { headers: { 'content-type': 'video/mp4' } });
    if (o.heic?.includes(name) && size === 'd') return new Response('not a picture sharp reads', { headers: { 'content-type': 'image/heic' } });
    // A different picture for each photo, so they are not the same file.
    const shade = [...name].reduce((sum, ch, k) => sum + ch.charCodeAt(0) * (k + 7), 0) * 4567;
    const buf = await sharp({ create: { ...sizeOf(name), channels: 3, background: `#${shade.toString(16).slice(-6).padStart(6, '0')}` } })
      .jpeg()
      .toBuffer();
    return new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/jpeg' } });
  });
}

const addCollection = (url = ALBUM, orientation?: string) =>
  db.insert(schema.collections).values({ name: 'Album', type: 'gphotos', config: { url, ...(orientation ? { orientation } : {}) }, createdAt: Date.now() }).returning().get();
const reload = (id: number) => db.select().from(schema.collections).where(eq(schema.collections.id, id)).get()!;
const pictures = (id: number) =>
  db
    .select({ img: schema.images })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(eq(schema.collectionItems.collectionId, id))
    .orderBy(schema.collectionItems.position)
    .all()
    .map((r) => r.img);
const keys = (id: number) => pictures(id).map((i) => path.parse(i.originalName!).name);

beforeAll(async () => {
  ensureDirs();
  db = openDb(path.join(os.tmpdir(), `eink-gphotos-${process.pid}.db`));
  return () => fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
});

describe('the Google Photos client', () => {
  it('finds each photo of the album page once, with its size when the page gives it, without the avatars', () => {
    const html = albumPage(['a', 'Pb', 'a']) + `"${PHOTO_HOST}${photoPath('c')}=w400"`;
    expect(extractPhotos(html)).toEqual([
      { path: photoPath('a'), width: 1920, height: 1440 },
      { path: photoPath('Pb'), width: 1440, height: 1920 },
      { path: photoPath('c') },
    ]);
    expect(extractPhotos(albumPage(['a'], false))).toEqual([{ path: photoPath('a') }]);
    expect(extractPhotos('<html>nothing here</html>')).toEqual([]);
  });

  it('takes the links Google gives for a shared album, and nothing else', () => {
    expect(isShareUrl('https://photos.app.goo.gl/AbCdEf123')).toBe(true);
    expect(isShareUrl(' https://photos.google.com/share/AF1QipX?key=abc ')).toBe(true);
    expect(isShareUrl('https://photos.google.com/u/1/share/AF1QipX?key=abc')).toBe(true);
    expect(isShareUrl('https://photos.google.com/album/AF1QipX')).toBe(false);
    expect(isShareUrl('http://photos.app.goo.gl/AbCdEf123')).toBe(false);
    expect(isShareUrl('https://example.com/photos.app.goo.gl/x')).toBe(false);
  });
});

describe('a shared album with more than one page', () => {
  it('reads the first page, its photos’ size and date, and the call for the next page from the album page’s data', () => {
    const { page, request } = readAlbumPage(dataPage(['a', 'Pb'], 'next-token'));
    expect(page).toEqual({
      photos: [
        // Taken at 10:00 UTC an hour ahead of UTC: 11:00 on the clock.
        { path: photoPath('a'), width: 1920, height: 1440, takenAt: Date.UTC(2020, 0, 1, 11) },
        { path: photoPath('Pb'), width: 1440, height: 1920, takenAt: Date.UTC(2020, 0, 2, 11) },
      ],
      next: 'next-token',
    });
    expect(request).toEqual({ rpc: 'snAcKc', args: ['AF1QipAlbum', null, null, 'the-key'] });
    expect(readAlbumPage('<html>no data</html>')).toEqual({ page: undefined, request: undefined });
  });

  it('asks for the next pages as the album page does, until the last one', async () => {
    google(() => [], { pages: [['a', 'b'], ['c', 'Pd'], ['e']] });
    const photos = await fetchAlbum(ALBUM);
    expect(photos.map((p) => p.path)).toEqual(['a', 'b', 'c', 'Pd', 'e'].map(photoPath));
    expect(photos[4].takenAt).toBe(Date.UTC(2020, 0, 5, 11));
    expect(calls.filter((c) => c.startsWith('batch'))).toEqual([
      'batch snAcKc ["AF1QipAlbum","t1",null,"the-key"]',
      'batch snAcKc ["AF1QipAlbum","t2",null,"the-key"]',
    ]);
  });

  it('syncs every page of the album, with the date Google gives', async () => {
    google(() => [], { pages: [['pa', 'pb'], ['pc']] });
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    expect(keys(c.id)).toEqual(['pa', 'pb', 'pc'].map((n) => photoKey(photoPath(n))));
    expect(pictures(c.id).map((i) => i.takenAt)).toEqual([0, 1, 2].map((i) => Date.UTC(2020, 0, 1 + i, 11)));
  });

  it('fails without changing the collection when a next page cannot be had', async () => {
    google(() => [], { pages: [['qa'], ['qb']] });
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    vi.stubGlobal('fetch', async (u: string) =>
      u.startsWith(BATCH_URL) ? new Response('nope', { status: 500 }) : new Response(dataPage(['qa'], 't1'), { headers: { 'content-type': 'text/html' } }),
    );
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(keys(c.id)).toHaveLength(2);
    expect(reload(c.id).syncError).toContain('service_http');
  });
});

describe('Google Photos collection settings', () => {
  it('rejects a missing link, one that is not a shared album, or an unknown orientation', () => {
    expect(() => checkGPhotosConfig({ url: ALBUM })).not.toThrow();
    expect(() => checkGPhotosConfig({ url: ALBUM, orientation: 'portrait' })).not.toThrow();
    expect(() => checkGPhotosConfig({ url: ALBUM, orientation: 'square' })).toThrow();
    expect(() => checkGPhotosConfig({})).toThrow();
    expect(() => checkGPhotosConfig({ url: 'https://photos.google.com/album/x' })).toThrow();
  });

  it('tells which sizes fit an orientation: a square or unknown one is neither wide nor upright', () => {
    expect(fits({ width: 4, height: 3 }, 'landscape')).toBe(true);
    expect(fits({ width: 3, height: 4 }, 'landscape')).toBe(false);
    expect(fits({ width: 3, height: 4 }, 'portrait')).toBe(true);
    expect(fits({ width: 3, height: 3 }, 'portrait')).toBe(false);
    expect(fits({ width: 3, height: 3 }, 'all')).toBe(true);
    expect(fits({}, 'portrait')).toBe(true);
  });

  it('is due when never synced, or not for six hours', () => {
    const c = addCollection();
    const now = new Date();
    expect(gphotosIsDue(c, now)).toBe(true);
    expect(gphotosIsDue({ ...c, lastSync: now.getTime() - 60_000 }, now)).toBe(false);
    expect(gphotosIsDue({ ...c, lastSync: now.getTime() - SYNC_EVERY_MS - 1 }, now)).toBe(true);
  });
});

describe('syncing a Google Photos album', () => {
  it('downloads the album’s photos in its order, and only the new ones the next time', async () => {
    let album = ['a', 'b', 'c'];
    google(() => album);
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    expect(keys(c.id)).toEqual(['a', 'b', 'c'].map((n) => photoKey(photoPath(n))));
    expect(reload(c.id)).toMatchObject({ syncError: null, itemCount: 3 });
    expect(reload(c.id).lastSync).toBeTruthy();
    // The originals, with their own date when they have one (these have none: no date, not today).
    expect(calls.filter((u) => u.endsWith('=d'))).toHaveLength(3);
    expect(pictures(c.id).every((i) => i.source === 'local' && i.takenAt === null)).toBe(true);
    // Not shown as uploads: they belong to an automatic collection.
    expect(db.select().from(schema.images).where(uploadsOnly(db)).all().some((i) => i.originalName?.startsWith('gphotos-'))).toBe(false);

    calls.length = 0;
    album = ['a', 'b', 'c', 'd'];
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(calls.filter((u) => u.startsWith(PHOTO_HOST))).toEqual([`${PHOTO_HOST}${photoPath('d')}=d`]);
    expect(keys(c.id)).toHaveLength(4);
  });

  it('takes out the photos no longer in the album, but not one on a Canvas', async () => {
    let album = ['e', 'f', 'g'];
    google(() => album);
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    const [e, f] = pictures(c.id);
    db.insert(schema.frames).values({ name: 'Test', host: '127.0.0.1:1', upstreamToken: 'gphotos', mode: 'push', currentImageId: f.id, createdAt: Date.now() }).run();
    album = ['g'];
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(keys(c.id)).toEqual([photoKey(photoPath('f')), photoKey(photoPath('g'))]);
    // Gone from the hub too: no other collection holds it.
    expect(db.select().from(schema.images).where(eq(schema.images.id, e.id)).get()).toBeUndefined();
  });

  it('leaves out videos, and takes a JPEG copy of an original the hub cannot read', async () => {
    google(() => ['h', 'v', 'k'], { videos: ['v'], heic: ['k'] });
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    expect(keys(c.id)).toEqual([photoKey(photoPath('h')), photoKey(photoPath('k'))]);
    expect(calls).toContain(`${PHOTO_HOST}${photoPath('k')}=w3840-h3840-no`);
    expect(reload(c.id).syncError).toBeNull();
  });

  it('keeps the photos it got when one fails, says so, and gets it the next time', async () => {
    google(() => ['m', 'n'], { failPhoto: 'n' });
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    expect(keys(c.id)).toEqual([photoKey(photoPath('m'))]);
    expect(reload(c.id).syncError).toContain('service_http');
    expect(reload(c.id).lastSync).toBeNull();

    google(() => ['m', 'n']);
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(keys(c.id)).toHaveLength(2);
    expect(reload(c.id).syncError).toBeNull();
  });

  it('keeps the pictures when the album page cannot be read, and tells why', async () => {
    google(() => ['p']);
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    google(() => [], { page: () => new Response('<html>Sign in</html>') });
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(keys(c.id)).toHaveLength(1);
    expect(reload(c.id).syncError).toContain('gphotos_no_photos');
    google(() => [], { page: () => new Response('gone', { status: 404 }) });
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(reload(c.id).syncError).toContain('service_not_found');
    expect(photosIn(db, c.id).size).toBe(1);
  });

  it('downloads only the photos of the chosen orientation, by the size the page gives', async () => {
    google(() => ['r', 'Ps', 't', 'Pu']);
    const c = addCollection(ALBUM, 'portrait');
    await refreshGPhotos({ db, log }, c);
    expect(keys(c.id)).toEqual([photoKey(photoPath('Ps')), photoKey(photoPath('Pu'))]);
    expect(calls.filter((u) => u.startsWith(PHOTO_HOST))).toHaveLength(2);
  });

  it('checks the photo itself when the page gives no size, and does not download one that does not fit again', async () => {
    google(() => ['w', 'Px'], { sizes: false });
    const c = addCollection(ALBUM, 'landscape');
    await refreshGPhotos({ db, log }, c);
    expect(keys(c.id)).toEqual([photoKey(photoPath('w'))]);
    // The upright one was downloaded to find out, and is gone from the hub.
    expect(db.select().from(schema.images).all().some((i) => i.originalName?.startsWith(photoKey(photoPath('Px'))))).toBe(false);
    calls.length = 0;
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(calls.filter((u) => u.startsWith(PHOTO_HOST))).toHaveLength(0);
  });

  it('takes out the photos that no longer fit when the orientation changes', async () => {
    google(() => ['y', 'Pz']);
    const c = addCollection();
    await refreshGPhotos({ db, log }, c);
    expect(keys(c.id)).toHaveLength(2);
    db.update(schema.collections).set({ config: { url: ALBUM, orientation: 'landscape' } }).where(eq(schema.collections.id, c.id)).run();
    await refreshGPhotos({ db, log }, reload(c.id));
    expect(keys(c.id)).toEqual([photoKey(photoPath('y'))]);
    expect(reload(c.id).itemCount).toBe(1);
  });

  it('stops when the collection is deleted while it syncs, and keeps nothing it downloaded', async () => {
    const before = db.select().from(schema.images).all().length;
    let c = addCollection();
    let photos = 0;
    // The collection goes after the first photos are downloaded, as when it is deleted during a long first sync.
    google(() => ['1a', '1b', '1c', '1d', '1e', '1f', '1g'], {
      onPhoto: () => {
        if (++photos === 3) db.delete(schema.collections).where(eq(schema.collections.id, c.id)).run();
      },
    });
    await refreshGPhotos({ db, log }, c);
    expect(calls.filter((u) => u.startsWith(PHOTO_HOST)).length).toBeLessThan(7);
    expect(db.select().from(schema.collectionItems).where(eq(schema.collectionItems.collectionId, c.id)).all()).toHaveLength(0);
    expect(db.select().from(schema.images).all()).toHaveLength(before);
  });

  it('syncs the albums that are due from the scheduler, and waits after a failure', async () => {
    db.delete(schema.collections).where(eq(schema.collections.type, 'gphotos')).run();
    google(() => [], { page: () => new Response('down', { status: 503 }) });
    const c = addCollection();
    const now = Date.now();
    await syncDueAlbums({ db, log }, now);
    expect(calls.filter((u) => u === ALBUM)).toHaveLength(1);
    // Failed a minute ago: not tried again yet.
    await syncDueAlbums({ db, log }, now + 60_000);
    expect(calls.filter((u) => u === ALBUM)).toHaveLength(1);

    google(() => ['q']);
    await syncDueAlbums({ db, log }, now + 31 * 60_000);
    expect(keys(c.id)).toEqual([photoKey(photoPath('q'))]);
    calls.length = 0;
    await syncDueAlbums({ db, log }, now + 32 * 60_000);
    expect(calls).toHaveLength(0);
  });
});

describe('DELETE /api/collections for Google Photos', () => {
  it('takes the album’s photos out of the hub with the collection, so they do not turn up as uploads', async () => {
    const { app } = await buildApp(db, { logger: false });
    try {
      google(() => ['d1', 'd2']);
      const c = addCollection();
      await refreshGPhotos({ db, log }, c);
      const ids = pictures(c.id).map((i) => i.id);
      expect(ids).toHaveLength(2);
      expect((await app.inject({ method: 'DELETE', url: `/api/collections/${c.id}` })).statusCode).toBe(200);
      expect(db.select().from(schema.images).all().filter((i) => ids.includes(i.id))).toHaveLength(0);
    } finally {
      await app.close();
    }
  });
});

describe('POST /api/collections for Google Photos', () => {
  it('rejects a link that is not a shared album, in the hub’s language', async () => {
    const { app } = await buildApp(db, { logger: false });
    try {
      setSetting(db, 'language', 'en');
      const res = await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Album', type: 'gphotos', config: { url: 'https://example.com' } } });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toContain('not a shared Google Photos album');
    } finally {
      await app.close();
    }
  });
});
