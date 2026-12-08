/**
 * Pages and sections that moved when the guide was reorganised, so links people saved (and links
 * from older hub versions) still land in the right place. Keys are `page` or `page#anchor` under
 * /guide/; the most specific match wins. Values are relative to /guide/.
 */
const moved: Record<string, string> = {
  weather: 'getting-started#weather',
  'weather#which-place': 'getting-started#set-the-hub-canvas-locations',
  'weather#on-the-photo': 'schedules#weather-in-the-label',
  'weather#in-ai-prompts': 'ai-images#placeholders',
  'getting-started#send-a-photo': 'sources#send-a-photo-by-hand',
  'getting-started#rotate-photos-automatically': 'getting-started#schedules',
  'getting-started#install-with-docker': 'docker#install',
  'getting-started#install-on-unraid': 'unraid',
  'getting-started#update': 'docker#update',
  'getting-started#set-the-hub-s-location': 'getting-started#set-the-hub-canvas-locations',
  'unraid#tailscale': 'access#with-unraid',
  'addresses#local-remote-or-exposed': 'access',
};

/** Where an old guide URL now lives, keeping the site's base (and version) prefix; null if it didn't move. */
export function movedTo(href: string, origin: string): string | null {
  const url = new URL(href, origin);
  const m = url.pathname.match(/^(.*\/guide\/)([\w-]+?)(?:\.html)?$/);
  if (!m) return null;
  const [, prefix, page] = m;
  const hash = decodeURIComponent(url.hash.slice(1));
  const target = (hash && moved[`${page}#${hash}`]) || moved[page];
  return target ? `${prefix}${target}` : null;
}
