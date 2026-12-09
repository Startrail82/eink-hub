import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The data directory is read when config loads, so it has to be set before the imports run.
vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.TMPDIR ?? '/tmp'}/eink-apod-test-${process.pid}`;
  process.env.AUTH_DISABLED = 'true';
});

import { ensureDirs } from '../src/config.js';
import { openDb, schema, setSetting } from '../src/db/index.js';
import type { Collection } from '../src/db/schema.js';
import { APOD_FEED_URL, APOD_URL, fetchApod, parseApodFeed, pictureExt, sizedUrl, type ApodEntry } from '../src/lib/apod/client.js';
import { apodConfig, apodIsDue, checkApodConfig, daysIn, refreshApod } from '../src/lib/apod/source.js';
import { uploadsOnly } from '../src/lib/sources/uploads.js';

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const log = { warn: () => {}, info: () => {}, error: () => {}, debug: () => {} } as never;

const day = (date: string, over: Partial<ApodEntry> = {}): ApodEntry => ({
  date,
  title: `Sky of ${date}`,
  explanation: `What you see on ${date}.`,
  media_type: 'image',
  url: `https://apod.nasa.gov/apod/image/${date}_small.jpg`,
  hdurl: `https://apod.nasa.gov/apod/image/${date}_big.jpg`,
  ...over,
});

let jpg: Buffer;
let db: ReturnType<typeof openDb>;
const calls: string[] = [];

/**
 * NASA as the tests want it: `api` answers the API, `feed` the APOD site's feed (down by default, as
 * it can be), and every picture address answers a small JPEG.
 */
function nasa(
  api: (url: URL) => Response | Promise<Response>,
  picture: (url: string) => Response = () => new Response(new Uint8Array(jpg), { headers: { 'content-type': 'image/jpeg' } }),
  feed: () => Response = () => new Response('upstream connect error', { status: 503 }),
) {
  vi.stubGlobal('fetch', async (u: string) => {
    calls.push(u);
    return u.startsWith(APOD_URL) ? api(new URL(u)) : u === APOD_FEED_URL ? feed() : picture(u);
  });
}
const apiCalls = () => calls.filter((u) => u.startsWith(APOD_URL));

/** One day of the feed, laid out as science.nasa.gov/feed/apod-basic/ does. */
const feedItem = (date: string, month: string, day: number, o: { title: string; alt?: string; explanation?: string; copyright?: string; hd?: string }) => `
	<item>
		<title>${o.title}</title>
		<link>https://science.nasa.gov/image-article/apod-${date.slice(0, 4)}-${month}-${day}-some-slug/</link>
		<pubDate>${new Date(`${date}T05:05:00Z`).toUTCString()}</pubDate>
		<apod:url>https://science.nasa.gov/image-article/apod-${date.slice(0, 4)}-${month}-${day}-some-slug/</apod:url>
		<apod:hdurl>${o.hd ?? `https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/${date}.jpg?w=8000&#038;h=4000&#038;fit=clip`}</apod:hdurl>
		<apod:copyright><![CDATA[${o.copyright ?? ''}]]></apod:copyright>
		<apod:alt>${o.alt ?? 'See Explanation.  Clicking on the picture will download the highest resolution version available.'}</apod:alt>
		<apod:explanation><![CDATA[<strong>Explanation:</strong> ${o.explanation ?? 'What are those <a href="x">clouds</a>?'}<br><br><strong>Tomorrow's picture:</strong> open space]]></apod:explanation>
	</item>`;
const FEED = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0" xmlns:apod="https://science.nasa.gov/apod/"><channel><title>APOD Basic</title>
${feedItem('2026-12-09', 'december', 9, { title: 'Gaia Discovers Thousands of Potential Exoplanets', alt: 'A video of the Milky Way plane as seen from the Solar System.', explanation: 'Today’s video depicts 963 twinkling lights.' })}
${feedItem('2026-12-08', 'december', 8, { title: 'Carina Nebula Complex', copyright: 'NASA, Roman &amp; friends' })}
${feedItem('2026-12-07', 'december', 7, { title: 'Clouds &#8217;round Andromeda' })}
${feedItem('2026-12-06', 'december', 6, { title: 'Solar Wind Sounds', alt: 'A video of the solar wind taken by the Parker Solar Probe.' })}
</channel></rss>`;
const xmlRes = (xml: string) => new Response(xml, { headers: { 'content-type': 'application/rss+xml' } });

const addCollection = (config: Record<string, unknown> = {}) =>
  db.insert(schema.collections).values({ name: 'APOD', type: 'apod', config, createdAt: Date.now() }).returning().get();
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
  db = openDb(path.join(os.tmpdir(), `eink-apod-${process.pid}.db`));
  jpg = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#123' } }).jpeg().toBuffer();
  return () => fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
  setSetting(db, 'apod.apiKey', '');
});

describe('the NASA APOD client', () => {
  it('asks with DEMO_KEY when there is no key of its own, and sorts the days oldest first', async () => {
    nasa(() => jsonRes([day('2026-12-09'), day('2026-12-07')]));
    const days = await fetchApod('', { startDate: '2026-12-02' });
    expect(days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-09']);
    const url = new URL(calls[0]);
    expect(url.searchParams.get('api_key')).toBe('DEMO_KEY');
    expect(url.searchParams.get('start_date')).toBe('2026-12-02');
  });

  it('asks for random days with count, and takes a single day as a list', async () => {
    nasa(() => jsonRes(day('1999-01-01')));
    expect((await fetchApod('mine', { count: 5 })).map((d) => d.date)).toEqual(['1999-01-01']);
    const url = new URL(calls[0]);
    expect(url.searchParams.get('count')).toBe('5');
    expect(url.searchParams.get('api_key')).toBe('mine');
  });

  it('says to add a key of its own when NASA runs out of calls', async () => {
    nasa(() => jsonRes({ error: { code: 'OVER_RATE_LIMIT' } }, 429));
    await expect(fetchApod('', { count: 1 })).rejects.toMatchObject({ service: 'apod', key: 'apod_rate_limited' });
  });

  it('takes the file extension from the picture address', () => {
    expect(pictureExt(day('2026-01-01', { hdurl: 'https://x/a/B.PNG' }))).toBe('.png');
    expect(pictureExt(day('2026-01-01', { hdurl: undefined, url: 'https://x/a/b' }))).toBe('.jpg');
  });
});

describe('the APOD site feed', () => {
  it('reads each day with its date, title, explanation, credit and picture, oldest first', () => {
    const days = parseApodFeed(FEED);
    expect(days.map((d) => d.date)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
    const carina = days.find((d) => d.date === '2026-12-08')!;
    expect(carina).toMatchObject({ title: 'Carina Nebula Complex', explanation: 'What are those clouds?', copyright: 'NASA, Roman & friends', media_type: 'image' });
    expect(carina.hdurl).toBe('https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026-12-08.jpg?w=8000&h=4000&fit=clip');
    expect(days.find((d) => d.date === '2026-12-07')!).toMatchObject({ title: 'Clouds ’round Andromeda', copyright: undefined });
  });

  it('tells video days apart, though they come with a still', () => {
    const kinds = Object.fromEntries(parseApodFeed(FEED).map((d) => [d.date, d.media_type]));
    expect(kinds).toEqual({ '2026-12-06': 'video', '2026-12-07': 'image', '2026-12-08': 'image', '2026-12-09': 'video' });
  });

  it('asks NASA’s image service for a picture no larger than needed', () => {
    const huge = 'https://assets.science.nasa.gov/dynamicimage/assets/x/Carina.jpg?w=45680&h=28406&fit=clip';
    expect(new URL(sizedUrl(huge)).searchParams.toString()).toBe('w=3200&h=1990&fit=clip');
    const small = 'https://assets.science.nasa.gov/dynamicimage/assets/x/a.jpg?w=960&h=1074&fit=clip';
    expect(sizedUrl(small)).toBe(small);
    expect(sizedUrl('https://apod.nasa.gov/apod/image/2512/big.jpg')).toBe('https://apod.nasa.gov/apod/image/2512/big.jpg');
  });
});

describe('a picture-of-the-day collection', () => {
  it('takes today’s picture from the APOD site feed, without the API, skipping a video day', async () => {
    nasa(() => jsonRes({}, 503), undefined, () => xmlRes(FEED));
    const c = addCollection();
    await refreshApod({ db, log }, c, new Date('2026-12-09T18:00:00Z'));
    expect(reload(c.id).syncError).toBeNull();
    expect(apiCalls()).toEqual([]);
    const [img] = pictures(c.id);
    expect(img).toMatchObject({ originalName: 'apod-2026-12-08.jpg', title: 'Carina Nebula Complex', description: 'What are those clouds?', credit: '© NASA, Roman & friends' });
    // 8000×4000 asked as 3200×1600.
    expect(calls).toContain('https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026-12-08.jpg?w=3200&h=1600&fit=clip');
  });

  it('on a video day adds a random day of the archive in its place, once, when asked to', async () => {
    // The feed's newest day (2026-12-09) is a video.
    nasa(() => jsonRes([day('1998-03-02'), day('2005-07-04')]), undefined, () => xmlRes(FEED));
    const c = addCollection({ randomOnVideo: true });
    await refreshApod({ db, log }, c, new Date('2026-12-09T18:00:00Z'));
    expect(reload(c.id).syncError).toBeNull();
    const [img] = pictures(c.id);
    expect(img.originalName).toBe('apod-1998-03-02-for-2026-12-09.jpg');
    expect(img.title).toBe('Sky of 1998-03-02');
    expect(new URL(apiCalls()[0]).searchParams.get('count')).toBe('5');
    // Checked again the same day: the video day already has its stand-in.
    calls.length = 0;
    await refreshApod({ db, log }, reload(c.id), new Date('2026-12-09T22:00:00Z'));
    expect(reload(c.id).itemCount).toBe(1);
    expect(apiCalls()).toEqual([]);
  });

  it('takes random days from the feed when the API fails', async () => {
    nasa(() => jsonRes({}, 503), undefined, () => xmlRes(FEED));
    const c = addCollection({ mode: 'random' });
    await refreshApod({ db, log }, c, new Date('2026-12-09T18:00:00Z'));
    expect(reload(c.id).syncError).toBeNull();
    expect([...daysIn(db, c.id)]).toHaveLength(1);
    expect(['2026-12-07', '2026-12-08']).toContain([...daysIn(db, c.id)][0]);
  });

  it('adds the newest picture with its title, explanation, credit and date, from the large picture', async () => {
    nasa(() => jsonRes([day('2026-12-08'), day('2026-12-09', { copyright: '\n  Jane  Doe\n' })]));
    const c = addCollection();
    await refreshApod({ db, log }, c, new Date('2026-12-09T18:00:00Z'));
    const row = reload(c.id);
    expect(row.syncError).toBeNull();
    expect(row.itemCount).toBe(1);
    const [img] = pictures(c.id);
    expect(img).toMatchObject({ source: 'local', originalName: 'apod-2026-12-09.jpg', title: 'Sky of 2026-12-09', description: 'What you see on 2026-12-09.', credit: '© Jane Doe' });
    expect(new Date(img.takenAt!).toISOString().slice(0, 10)).toBe('2026-12-09');
    expect(calls).toContain('https://apod.nasa.gov/apod/image/2026-12-09_big.jpg');
    expect(calls).not.toContain('https://apod.nasa.gov/apod/image/2026-12-09_small.jpg');
  });

  it('falls back to the normal picture when the large one fails, and leaves the credit empty without a copyright', async () => {
    nasa(
      () => jsonRes([day('2026-11-30')]),
      (u) => (u.endsWith('_big.jpg') ? new Response('gone', { status: 404 }) : new Response(new Uint8Array(jpg), { headers: { 'content-type': 'image/jpeg' } })),
    );
    const c = addCollection();
    await refreshApod({ db, log }, c, new Date('2026-12-01T12:00:00Z'));
    const [img] = pictures(c.id);
    expect(img.credit).toBeNull();
    expect(calls).toContain('https://apod.nasa.gov/apod/image/2026-11-30_small.jpg');
  });

  it('skips a video day and keeps the last picture', async () => {
    const c = addCollection();
    nasa(() => jsonRes([day('2026-10-01')]));
    await refreshApod({ db, log }, c, new Date('2026-10-01T12:00:00Z'));
    calls.length = 0;
    nasa(() => jsonRes([day('2026-10-01'), day('2026-10-02', { media_type: 'video', url: 'https://youtube.com/x', hdurl: undefined })]));
    await refreshApod({ db, log }, c, new Date('2026-10-02T12:00:00Z'));
    const row = reload(c.id);
    expect(row.itemCount).toBe(1);
    expect(row.lastSync).toBe(new Date('2026-10-02T12:00:00Z').getTime());
    expect([...daysIn(db, c.id)]).toEqual(['2026-10-01']);
    // Nothing new to download.
    expect(calls.filter((u) => !u.startsWith(APOD_URL) && u !== APOD_FEED_URL)).toEqual([]);
  });

  it('does not add the same day twice, and keeps only the newest pictures', async () => {
    const c = addCollection({ keep: 2 });
    for (const d of ['2026-09-01', '2026-09-02', '2026-09-02', '2026-09-03']) {
      nasa(() => jsonRes([day(d)]));
      await refreshApod({ db, log }, reload(c.id), new Date(`${d}T12:00:00Z`));
    }
    expect([...daysIn(db, c.id)].sort()).toEqual(['2026-09-02', '2026-09-03']);
    expect(reload(c.id).itemCount).toBe(2);
  });

  it('in random mode adds one day from the archive that it does not hold yet', async () => {
    const c = addCollection({ mode: 'random' });
    nasa(() => jsonRes([day('2001-05-05'), day('2002-06-06', { media_type: 'video' }), day('2003-07-07')]));
    await refreshApod({ db, log }, c, new Date('2026-12-09T12:00:00Z'));
    await refreshApod({ db, log }, reload(c.id), new Date('2026-12-10T12:00:00Z'));
    expect(new URL(apiCalls()[0]).searchParams.get('count')).toBe('5');
    expect([...daysIn(db, c.id)].sort()).toEqual(['2001-05-05', '2003-07-07']);
  });

  it('uses the key saved in Settings', async () => {
    setSetting(db, 'apod.apiKey', 'own-key');
    nasa(() => jsonRes([]));
    await refreshApod({ db, log }, addCollection(), new Date());
    expect(new URL(apiCalls()[0]).searchParams.get('api_key')).toBe('own-key');
  });

  it('keeps a failure on the collection instead of throwing', async () => {
    nasa(() => jsonRes({}, 429));
    const c = addCollection({ mode: 'random' });
    await expect(refreshApod({ db, log }, c, new Date())).resolves.toBeUndefined();
    expect(JSON.parse(reload(c.id).syncError!)).toMatchObject({ key: 'apod_rate_limited' });
  });

  it('keeps its pictures out of the Uploads source', async () => {
    nasa(() => jsonRes([day('2026-08-08')]));
    const c = addCollection();
    await refreshApod({ db, log }, c, new Date('2026-08-08T12:00:00Z'));
    const [img] = pictures(c.id);
    const uploads = db.select({ id: schema.images.id }).from(schema.images).where(uploadsOnly(db)).all();
    expect(uploads.map((r) => r.id)).not.toContain(img.id);
  });
});

describe('when to ask NASA again', () => {
  const col = (lastSync: number | null, config: Record<string, unknown> = {}) => ({ lastSync, config }) as Collection;
  const at = (s: string) => new Date(s);

  it('asks when it never did, on a new day, and for today’s picture every few hours', () => {
    expect(apodIsDue(col(null), new Date())).toBe(true);
    const morning = at('2026-12-09T08:00:00').getTime();
    expect(apodIsDue(col(morning), at('2026-12-09T09:00:00'))).toBe(false);
    expect(apodIsDue(col(morning), at('2026-12-09T12:00:00'))).toBe(true);
    expect(apodIsDue(col(morning), at('2026-12-10T08:30:00'))).toBe(true);
  });

  it('in random mode only asks once a day', () => {
    const morning = at('2026-12-09T08:00:00').getTime();
    expect(apodIsDue(col(morning, { mode: 'random' }), at('2026-12-09T20:00:00'))).toBe(false);
    expect(apodIsDue(col(morning, { mode: 'random' }), at('2026-12-10T08:00:00'))).toBe(true);
  });
});

describe('collection settings', () => {
  it('fill in what is missing', () => {
    expect(apodConfig({ config: {} })).toEqual({ mode: 'today', keep: 7, randomOnVideo: false });
    expect(apodConfig({ config: { mode: 'random', keep: 500, randomOnVideo: true } })).toEqual({ mode: 'random', keep: 500, randomOnVideo: true });
  });

  it('reject what could never work', () => {
    expect(() => checkApodConfig({})).not.toThrow();
    expect(() => checkApodConfig({ mode: 'random', keep: 3 })).not.toThrow();
    expect(() => checkApodConfig({ mode: 'yesterday' })).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() => checkApodConfig({ keep: 0 })).not.toThrow();
    expect(() => checkApodConfig({ keep: -1 })).toThrow();
    expect(() => checkApodConfig({ keep: 2.5 })).toThrow();
    expect(() => checkApodConfig({ randomOnVideo: 'yes' })).toThrow();
  });
});
