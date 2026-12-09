import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The data directory is read when config loads, so it has to be set before the imports run.
vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.TMPDIR ?? '/tmp'}/eink-commons-test-${process.pid}`;
  process.env.AUTH_DISABLED = 'true';
});

import { ensureDirs } from '../src/config.js';
import { openDb, schema, setSetting } from '../src/db/index.js';
import type { Collection } from '../src/db/schema.js';
import { FEED_URL, fetchFeatured, fileTitle, isPicture, pictureUrls, plateText, thumbAt, wikiLang, type CommonsDay } from '../src/lib/commons/client.js';
import { checkCommonsConfig, commonsConfig, commonsIsDue, daysIn, refreshCommons } from '../src/lib/commons/source.js';
import { uploadsOnly } from '../src/lib/sources/uploads.js';

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const log = { warn: () => {}, info: () => {}, error: () => {}, debug: () => {} } as never;

const UP = 'https://upload.wikimedia.org/wikipedia/commons';

/** The feed's `image` of a day, as api.wikimedia.org gives it. */
const featured = (date: string, o: { file?: string; width?: number; height?: number; lang?: string; text?: string; captions?: Record<string, string>; artist?: string; license?: string } = {}) => {
  const file = o.file ?? `Sky_of_${date}.jpg`;
  return {
    image: {
      title: `File:${file}`,
      thumbnail: { source: `${UP}/thumb/a/ab/${file}/960px-${file}${file.endsWith('.svg') ? '.png' : ''}?utm_source=commons.wikimedia.org`, width: 960, height: 640 },
      image: { source: `${UP}/a/ab/${file}?utm_source=commons.wikimedia.org`, width: o.width ?? 4000, height: o.height ?? 3000 },
      file_page: `https://commons.wikimedia.org/wiki/File:${file}`,
      artist: { html: '<a>x</a>', text: o.artist ?? '  Jane\n Doe ' },
      license: { type: o.license ?? 'CC BY-SA 4.0', code: 'cc-by-sa-4.0' },
      description: { html: '<b>x</b>', text: o.text ?? `What you see on ${date}.`, lang: o.lang ?? 'en' },
      structured: { captions: o.captions ?? {} },
    },
  };
};

let jpg: Buffer;
let db: ReturnType<typeof openDb>;
const calls: string[] = [];

/** Wikimedia as the tests want it: `feed` answers each day (404 when it gives nothing), and every picture address a small JPEG. */
function wikimedia(
  feed: (lang: string, day: string) => unknown,
  picture: (url: string) => Response = () => new Response(new Uint8Array(jpg), { headers: { 'content-type': 'image/jpeg' } }),
) {
  vi.stubGlobal('fetch', async (u: string) => {
    calls.push(u);
    const m = /\/wikipedia\/([a-z-]+)\/featured\/(\d{4})\/(\d{2})\/(\d{2})$/.exec(u);
    if (u.startsWith(FEED_URL) && m) {
      const body = feed(m[1], `${m[2]}-${m[3]}-${m[4]}`);
      return body === undefined ? jsonRes({ status: 404, title: 'Not found.' }, 404) : body instanceof Response ? body : jsonRes(body);
    }
    return picture(u);
  });
}
const feedCalls = () => calls.filter((u) => u.startsWith(FEED_URL));
const pictureCalls = () => calls.filter((u) => !u.startsWith(FEED_URL));

const addCollection = (config: Record<string, unknown> = {}) =>
  db.insert(schema.collections).values({ name: 'Commons', type: 'commons', config, createdAt: Date.now() }).returning().get();
const reload = (id: number) => db.select().from(schema.collections).all().find((c) => c.id === id)!;
const pictures = (id: number) =>
  db
    .select({ img: schema.images })
    .from(schema.collectionItems)
    .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
    .where(eq(schema.collectionItems.collectionId, id))
    .all()
    .map((r) => r.img);

const day = (date: string, over: Partial<CommonsDay> = {}): CommonsDay => ({
  date,
  file: 'Sky.jpg',
  original: { url: `${UP}/a/ab/Sky.jpg`, width: 4000, height: 3000 },
  thumbUrl: `${UP}/thumb/a/ab/Sky.jpg/960px-Sky.jpg?utm_source=x`,
  artist: 'Jane Doe',
  license: 'CC BY-SA 4.0',
  description: 'A sky.',
  descriptionLang: 'en',
  captions: {},
  ...over,
});

beforeAll(async () => {
  ensureDirs();
  db = openDb(path.join(os.tmpdir(), `eink-commons-${process.pid}.db`));
  jpg = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#123' } }).jpeg().toBuffer();
  return () => fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  calls.length = 0;
  setSetting(db, 'language', 'en');
});

describe('the Wikimedia feed client', () => {
  it('asks the Wikipedia of the hub’s language for a day, and reads its picture', async () => {
    wikimedia(() => featured('2026-12-08', { file: 'Kłodzko_window.JPG' }));
    const d = await fetchFeatured('es', '2026-12-08');
    expect(calls[0]).toBe(`${FEED_URL}/es/featured/2026/12/08`);
    expect(d).toMatchObject({ date: '2026-12-08', file: 'Kłodzko_window.JPG', artist: 'Jane Doe', license: 'CC BY-SA 4.0', original: { width: 4000, height: 3000 } });
  });

  it('has no picture for a day out of the feed’s range', async () => {
    wikimedia(() => undefined);
    await expect(fetchFeatured('en', '2015-06-10')).resolves.toBeUndefined();
  });

  it('turns any other failure into a service error', async () => {
    wikimedia(() => new Response('busy', { status: 503 }));
    await expect(fetchFeatured('en', '2026-12-08')).rejects.toMatchObject({ service: 'commons', key: 'service_http' });
  });

  it('uses the Chinese Wikipedia for Traditional Chinese', () => {
    expect(wikiLang('zh-TW')).toBe('zh');
    expect(wikiLang('eu')).toBe('eu');
  });

  it('takes pictures and drawings, but not videos or sounds', () => {
    expect(isPicture(day('2026-01-01', { file: 'a.JPG' }))).toBe(true);
    expect(isPicture(day('2026-01-01', { file: 'map.svg' }))).toBe(true);
    expect(isPicture(day('2026-01-01', { file: 'scan.tif' }))).toBe(true);
    expect(isPicture(day('2026-01-01', { file: 'clip.webm' }))).toBe(false);
    expect(isPicture(day('2026-01-01', { file: 'song.ogg' }))).toBe(false);
    // A drawing or a TIFF only comes as Commons' copy: without one it is passed over, not a failure.
    expect(isPicture(day('2026-01-01', { file: 'map.svg', thumbUrl: undefined }))).toBe(false);
    expect(isPicture(day('2026-01-01', { file: 'a.jpg', thumbUrl: undefined }))).toBe(true);
  });
});

describe('the size downloaded', () => {
  it('asks Commons for a copy 1920 pixels wide of a large picture, with the original as a fallback', () => {
    expect(pictureUrls(day('2026-01-01'))).toEqual([`${UP}/thumb/a/ab/Sky.jpg/1920px-Sky.jpg`, `${UP}/a/ab/Sky.jpg`]);
  });

  it('takes the original of a small picture', () => {
    expect(pictureUrls(day('2026-01-01', { original: { url: `${UP}/a/ab/Sky.jpg`, width: 1600, height: 1200 } }))).toEqual([`${UP}/a/ab/Sky.jpg`]);
  });

  it('takes a drawing or a TIFF only as Commons’ copy', () => {
    expect(pictureUrls(day('2026-01-01', { file: 'Map.svg', original: { url: `${UP}/a/ab/Map.svg`, width: 512, height: 512 }, thumbUrl: `${UP}/thumb/a/ab/Map.svg/960px-Map.svg.png` }))).toEqual([
      `${UP}/thumb/a/ab/Map.svg/1920px-Map.svg.png`,
    ]);
    expect(thumbAt(`${UP}/thumb/a/ab/Scan.tif/lossy-page1-960px-Scan.tif.jpg`)).toBe(`${UP}/thumb/a/ab/Scan.tif/lossy-page1-1920px-Scan.tif.jpg`);
  });
});

describe('the plate', () => {
  it('shows the file name as the title and the author with the licence', () => {
    expect(plateText(day('2026-01-01', { file: 'Laon_Cathedral_Vaults_01.JPG' }), 'en')).toEqual({
      title: 'Laon Cathedral Vaults 01',
      description: 'A sky.',
      credit: 'Jane Doe · CC BY-SA 4.0',
    });
    expect(plateText(day('2026-01-01', { artist: '' }), 'en').credit).toBe('CC BY-SA 4.0');
  });

  it('makes a short title of the file name, without a counter or the author the credit already names', () => {
    expect(fileTitle('013_White-throated_kingfisher_in_Keoladeo_National_Park_Photo_by_Giles_Laurent.jpg')).toBe('White-throated kingfisher in Keoladeo National Park');
    expect(fileTitle('Lighthouse at dusk - by Jane Doe.jpg')).toBe('Lighthouse at dusk');
    expect(fileTitle('Old harbour (by John Smith).png')).toBe('Old harbour');
    expect(fileTitle('2014 Kłodzko, kościół 32.JPG')).toBe('2014 Kłodzko, kościół 32');
    expect(fileTitle('Stand by Me statue.jpg')).toBe('Stand by Me statue');
    expect(fileTitle('42.jpg')).toBe('42');
  });

  it('takes the description in the hub’s language, else its caption in that language, else the English one', () => {
    expect(plateText(day('2026-01-01', { description: 'Un cielo.', descriptionLang: 'es' }), 'es').description).toBe('Un cielo.');
    expect(plateText(day('2026-01-01', { captions: { fr: 'Un ciel' } }), 'fr').description).toBe('Un ciel');
    expect(plateText(day('2026-01-01', { captions: { fr: 'Un ciel' } }), 'de').description).toBe('A sky.');
    expect(plateText(day('2026-01-01', { description: '天空', descriptionLang: 'zh', captions: { 'zh-hant': '天空 (繁)' } }), 'zh-TW').description).toBe('天空 (繁)');
  });
});

describe('a Commons picture-of-the-day collection', () => {
  it('adds today’s picture with its description, author, licence and date, at 1920 pixels wide', async () => {
    setSetting(db, 'language', 'es');
    wikimedia((lang, d) => featured(d, { lang, text: `Lo que se ve el ${d}.` }));
    const c = addCollection();
    await refreshCommons({ db, log }, c, new Date('2026-12-09T18:00:00Z'));
    expect(reload(c.id).syncError).toBeNull();
    const [img] = pictures(c.id);
    expect(img).toMatchObject({ source: 'local', originalName: 'commons-2026-12-09.jpg', title: 'Sky of 2026-12-09', description: 'Lo que se ve el 2026-12-09.', credit: 'Jane Doe · CC BY-SA 4.0' });
    expect(new Date(img.takenAt!).toISOString().slice(0, 10)).toBe('2026-12-09');
    expect(feedCalls()).toEqual([`${FEED_URL}/es/featured/2026/12/09`]);
    expect(pictureCalls()).toEqual([`${UP}/thumb/a/ab/Sky_of_2026-12-09.jpg/1920px-Sky_of_2026-12-09.jpg`]);
  });

  it('stores a drawing as the PNG Commons makes of it', async () => {
    wikimedia((_l, d) => featured(d, { file: 'Map.svg' }), () => new Response(new Uint8Array(jpg), { headers: { 'content-type': 'image/png' } }));
    const c = addCollection();
    await refreshCommons({ db, log }, c, new Date('2026-11-20T12:00:00Z'));
    expect(pictures(c.id)[0]?.originalName).toBe('commons-2026-11-20.png');
  });

  it('does not add the same day twice, nor ask Commons again for it', async () => {
    const c = addCollection();
    wikimedia((_l, d) => featured(d));
    await refreshCommons({ db, log }, c, new Date('2026-10-01T08:00:00Z'));
    calls.length = 0;
    await refreshCommons({ db, log }, reload(c.id), new Date('2026-10-01T20:00:00Z'));
    expect(reload(c.id).itemCount).toBe(1);
    expect(calls).toEqual([]);
  });

  it('on a video day, or before today’s is out, keeps the newest picture it can find', async () => {
    wikimedia((_l, d) => (d === '2026-09-10' ? featured(d, { file: 'Clip.webm' }) : d === '2026-09-09' ? featured(d) : undefined));
    const c = addCollection();
    await refreshCommons({ db, log }, c, new Date('2026-09-10T12:00:00Z'));
    expect([...daysIn(db, c.id)]).toEqual(['2026-09-09']);
  });

  it('passes over a day that fails and takes the one before it', async () => {
    wikimedia((_l, d) => (d === '2026-09-20' ? new Response('busy', { status: 503 }) : featured(d)));
    const c = addCollection();
    await refreshCommons({ db, log }, c, new Date('2026-09-20T12:00:00Z'));
    expect(reload(c.id).syncError).toBeNull();
    expect([...daysIn(db, c.id)]).toEqual(['2026-09-19']);
  });

  it('on a video day adds a random day of the archive in its place, once, when asked to', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    wikimedia((_l, d) => featured(d, d === '2026-09-25' ? { file: 'Clip.webm' } : {}));
    const c = addCollection({ randomOnVideo: true });
    await refreshCommons({ db, log }, c, new Date('2026-09-25T12:00:00Z'));
    expect(reload(c.id).syncError).toBeNull();
    expect(pictures(c.id).map((i) => i.originalName)).toEqual(['commons-2016-01-01-for-2026-09-25.jpg']);
    // Checked again the same day: the video day already has its stand-in.
    calls.length = 0;
    await refreshCommons({ db, log }, reload(c.id), new Date('2026-09-25T20:00:00Z'));
    expect(reload(c.id).itemCount).toBe(1);
    expect(calls).toEqual([]);
  });

  it('keeps only the newest pictures', async () => {
    const c = addCollection({ keep: 2 });
    wikimedia((_l, d) => featured(d));
    for (const d of ['2026-08-01', '2026-08-02', '2026-08-03']) await refreshCommons({ db, log }, reload(c.id), new Date(`${d}T12:00:00Z`));
    expect([...daysIn(db, c.id)].sort()).toEqual(['2026-08-02', '2026-08-03']);
    expect(reload(c.id).itemCount).toBe(2);
  });

  it('in random mode adds a picture of a random day since 2016, skipping videos', async () => {
    // The first random day (the very first of the feed) is a video, the second (the last one, yesterday) a picture.
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.999999);
    wikimedia((_l, d) => featured(d, d === '2016-01-01' ? { file: 'Clip.ogv' } : {}));
    const c = addCollection({ mode: 'random' });
    await refreshCommons({ db, log }, c, new Date('2026-12-09T12:00:00Z'));
    expect(feedCalls().map((u) => u.slice(-10))).toEqual(['2016/01/01', '2026/12/08']);
    expect([...daysIn(db, c.id)]).toEqual(['2026-12-08']);
  });

  it('falls back to the original when Commons’ copy fails', async () => {
    wikimedia(
      (_l, d) => featured(d),
      (u) => (u.includes('/thumb/') ? new Response('nope', { status: 400 }) : new Response(new Uint8Array(jpg), { headers: { 'content-type': 'image/jpeg' } })),
    );
    const c = addCollection();
    await refreshCommons({ db, log }, c, new Date('2026-07-07T12:00:00Z'));
    expect(reload(c.id).itemCount).toBe(1);
    expect(pictureCalls()[1]).toBe(`${UP}/a/ab/Sky_of_2026-07-07.jpg?utm_source=commons.wikimedia.org`);
  });

  it('keeps a failure on the collection instead of throwing', async () => {
    wikimedia(() => new Response('busy', { status: 503 }));
    const c = addCollection();
    await expect(refreshCommons({ db, log }, c, new Date('2026-06-06T12:00:00Z'))).resolves.toBeUndefined();
    expect(JSON.parse(reload(c.id).syncError!)).toMatchObject({ key: 'service_http' });
    const logged = db.select().from(schema.serviceErrors).all().at(-1);
    expect(logged).toMatchObject({ service: 'commons', collectionId: c.id });
  });

  it('keeps its pictures out of the Uploads source', async () => {
    wikimedia((_l, d) => featured(d));
    const c = addCollection();
    await refreshCommons({ db, log }, c, new Date('2026-05-05T12:00:00Z'));
    const [img] = pictures(c.id);
    const uploads = db.select({ id: schema.images.id }).from(schema.images).where(uploadsOnly(db)).all();
    expect(uploads.map((r) => r.id)).not.toContain(img.id);
  });
});

describe('when to ask Commons again', () => {
  const col = (lastSync: number | null, config: Record<string, unknown> = {}) => ({ lastSync, config }) as Collection;

  it('asks when it never did, on a new day here, and for today’s picture on a new day in UTC', () => {
    expect(commonsIsDue(col(null), new Date())).toBe(true);
    const morning = new Date('2026-12-09T08:00:00Z').getTime();
    expect(commonsIsDue(col(morning), new Date('2026-12-09T09:00:00Z'))).toBe(false);
    // Commons' new day may begin hours before or after the hub's.
    const late = new Date('2026-12-09T23:30:00Z').getTime();
    expect(commonsIsDue(col(late), new Date('2026-12-10T00:10:00Z'))).toBe(true);
  });

  it('in random mode only asks once a day', () => {
    const morning = new Date('2026-12-09T08:00:00Z').getTime();
    expect(commonsIsDue(col(morning, { mode: 'random' }), new Date('2026-12-09T20:00:00Z'))).toBe(false);
    expect(commonsIsDue(col(morning, { mode: 'random' }), new Date('2026-12-10T12:00:00Z'))).toBe(true);
  });
});

describe('collection settings', () => {
  it('fill in what is missing', () => {
    expect(commonsConfig({ config: {} })).toEqual({ mode: 'today', keep: 7, randomOnVideo: false });
    expect(commonsConfig({ config: { mode: 'random', keep: 500, randomOnVideo: true } })).toEqual({ mode: 'random', keep: 500, randomOnVideo: true });
  });

  it('reject what could never work', () => {
    expect(() => checkCommonsConfig({})).not.toThrow();
    expect(() => checkCommonsConfig({ mode: 'random', keep: 3 })).not.toThrow();
    expect(() => checkCommonsConfig({ mode: 'yesterday' })).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() => checkCommonsConfig({ keep: 0 })).not.toThrow();
    expect(() => checkCommonsConfig({ keep: -1 })).toThrow();
    expect(() => checkCommonsConfig({ keep: 2.5 })).toThrow();
    expect(() => checkCommonsConfig({ randomOnVideo: 'yes' })).toThrow();
  });
});
