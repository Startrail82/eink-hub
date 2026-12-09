import { AiError } from './providers.js';
import { badAnswer, httpFailure, networkFailure } from '../errors.js';

export type PromptVars = Record<string, string>;

/**
 * Choose one option of every {pick: a | b | c}, at random for every picture. An option can hold {name}
 * tags and other picks (the innermost is chosen first), and an empty option means "nothing"
 * ({pick: | with a cat}). The tag may be written {Pick : a | b} too; whatever still looks like a pick
 * after that is dropped, so it never reaches the generator as typed: one without a colon as a whole,
 * one never closed from "{pick" up to the next tag or the end of the line.
 */
export function choosePicks(template: string, random: () => number = Math.random): string {
  const pick = /\{\s*pick\s*:((?:[^{}]|\{\w+\})*)\}/gi;
  let out = template;
  for (let i = 0; i < 10; i++) {
    const next = out.replace(pick, (_, list: string) => {
      const options = list.split('|').map((o) => o.trim());
      return options[Math.floor(random() * options.length)];
    });
    if (next === out) break;
    out = next;
  }
  return out.replace(/\{\s*pick\b[^{}]*\}/gi, '').replace(/\{\s*pick\b[^{}\n]*/gi, '');
}

/**
 * Replace {name} with its value; unknown names become empty so a typo never leaks into the prompt.
 * {pick: a | b | c} becomes one of its options (see choosePicks).
 */
export function fillTemplate(template: string, vars: PromptVars, random: () => number = Math.random): string {
  return choosePicks(template, random)
    .replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** Variables every source offers. */
function nearestHour(now: Date) {
  const d = new Date(now);
  d.setMinutes(d.getMinutes() >= 30 ? 60 : 0, 0, 0);
  return d;
}

export function commonVars(now = new Date()): PromptVars {
  return {
    date: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now),
    // Nearest full hour in the Hub's time zone: a picture is made ~10 minutes before the Canvas changes.
    time: `${String(nearestHour(now).getHours()).padStart(2, '0')}:00`,
    season: ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][now.getMonth()],
  };
}

async function fetchText(url: string, accept: string, limit: number): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept, 'user-agent': 'eink-hub' }, signal: AbortSignal.timeout(15_000), redirect: 'follow' });
  } catch (err) {
    const host = new URL(url).host;
    throw new AiError(`${host}: ${(err as Error).name === 'TimeoutError' ? 'no answer in time' : ((err as Error).cause as Error | undefined)?.message ?? (err as Error).message}`, networkFailure(host, err));
  }
  if (!res.ok) throw new AiError(`${new URL(url).host} answered ${res.status}`, httpFailure(new URL(url).host, res.status));
  // Stop reading as soon as the limit is passed, instead of loading a huge answer first.
  const tooLarge = () => new AiError(`${new URL(url).host}: the answer is too large`, badAnswer(new URL(url).host));
  if (Number(res.headers.get('content-length')) > limit) throw tooLarge();
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// --- RSS / Atom ---------------------------------------------------------------------------

export interface FeedItem {
  /** Stable identifier used to remember which items were already illustrated. */
  id: string;
  title: string;
  description: string;
  link: string;
  published: number | null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, dec, hex, name) => {
      const code = dec ? +dec : hex ? parseInt(hex, 16) : undefined;
      if (code !== undefined) return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
      return ENTITIES[(name as string).toLowerCase()] ?? m;
    });
}

/** Plain text of a feed field: entities decoded, markup dropped, whitespace tidied. */
function text(s: string): string {
  return decode(decode(s).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}

// Shared with the other feed readers (the NASA picture of the day).
export { decode as decodeEntities, tag as feedTag, text as feedText };

/** A minimal reader for RSS 2.0 and Atom: enough to get titles and summaries out of a news feed. */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  const items: FeedItem[] = [];
  for (const b of blocks) {
    const title = text(tag(b, 'title'));
    if (!title) continue;
    const atomLink = b.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i)?.[1];
    const link = text(tag(b, 'link')) || (atomLink ? decode(atomLink) : '');
    const date = Date.parse(text(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date')));
    items.push({
      id: text(tag(b, 'guid') || tag(b, 'id')) || link || title,
      title,
      description: text(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content')).slice(0, 500),
      link,
      published: Number.isFinite(date) ? date : null,
    });
  }
  return items;
}

/** The feed's items, newest first (feeds that list oldest first are reordered by date). */
export async function fetchFeed(url: string): Promise<FeedItem[]> {
  const items = parseFeed(await fetchText(url, 'application/rss+xml, application/atom+xml, application/xml, text/xml', 3_000_000));
  if (!items.length) throw new AiError('No items found in the feed', { key: 'ai_feed_empty' });
  return items.every((i) => i.published !== null) ? [...items].sort((a, b) => b.published! - a.published!) : items;
}

/** Newest item whose id is not in `seen`. */
export function nextFeedItem(items: FeedItem[], seen: string[]): FeedItem | null {
  const done = new Set(seen);
  return items.find((i) => !done.has(i.id)) ?? null;
}
