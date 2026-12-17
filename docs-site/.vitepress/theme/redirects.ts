/**
 * Pages and sections that moved when the guide was reorganised, so links people saved (and links
 * from older hub versions) still land in the right place. Keys are `page` or `page#anchor` under
 * /guide/; the most specific match wins. Values are relative to /guide/.
 */
const moved: Record<string, string> = {
  weather: 'weather-report#weather-source',
  'weather#which-place': 'locations',
  'weather#on-the-photo': 'labels#weather-in-the-label',
  'weather#in-ai-prompts': 'ai-images#placeholders',
  'getting-started#send-a-photo': 'sending#send-a-photo-by-hand',
  'sources#send-a-photo-by-hand': 'sending#send-a-photo-by-hand',
  'getting-started#rotate-photos-automatically': 'schedules',
  'getting-started#install-with-docker': 'docker#install',
  'getting-started#install-on-unraid': 'unraid',
  'getting-started#update': 'docker#update',
  'getting-started#set-the-hub-s-location': 'locations',
  'getting-started#set-the-hub-canvas-locations': 'locations',
  'getting-started#hub-location': 'locations#hub-location',
  'getting-started#canvas-location': 'locations#canvas-location',
  'getting-started#weather': 'weather-report#weather-source',
  'getting-started#set-the-location-and-the-weather': 'locations',
  'getting-started#wake-bloomin8-frames': 'bluetooth',
  'getting-started#when-something-fails': 'logs',
  'locations#weather': 'weather-report#weather-source',
  'getting-started#hub-log': 'logs#hub-log',
  'getting-started#service-errors': 'logs#service-errors',
  'unraid#tailscale': 'access#with-unraid',
  'addresses#local-remote-or-exposed': 'access',
  'schedules#collections': 'collections',
  'schedules#pausing-a-canvas': 'schedules#pausing',
  'schedules#label-on-the-photo': 'labels',
  'schedules#weather-in-the-label': 'labels#weather-in-the-label',
  'schedules#label-colour': 'labels#label-colour',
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
