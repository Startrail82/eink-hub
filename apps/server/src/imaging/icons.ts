import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun, type IconNode } from 'lucide';

/**
 * Lucide icons the photo label can draw (the same set the web UI uses). A caption carries one as
 * a token in its text, so it stays a plain string for the render hash and the tests; `addCaption`
 * draws the token as the icon, in the label's text colour.
 */
export const captionIcons = {
  sun: Sun,
  moon: Moon,
  'cloud-sun': CloudSun,
  'cloud-moon': CloudMoon,
  cloud: Cloud,
  'cloud-fog': CloudFog,
  'cloud-drizzle': CloudDrizzle,
  'cloud-rain': CloudRain,
  'cloud-snow': CloudSnow,
  'cloud-lightning': CloudLightning,
} satisfies Record<string, IconNode>;

export type CaptionIcon = keyof typeof captionIcons;

/** Private-use character around an icon name: never part of a date, a place or a translation. */
const MARK = '\uE000';
const TOKEN = new RegExp(`${MARK}([a-z-]+)${MARK}`, 'g');

export const iconToken = (name: CaptionIcon) => `${MARK}${name}${MARK}`;

const isIcon = (name: string): name is CaptionIcon => Object.hasOwn(captionIcons, name);

/** A caption as text pieces and icons, in order. Text pieces are trimmed; empty ones are left out. */
export function splitCaption(caption: string): ({ text: string } | { icon: CaptionIcon })[] {
  const out: ({ text: string } | { icon: CaptionIcon })[] = [];
  const pushText = (t: string) => {
    const text = t.replaceAll(MARK, '').trim();
    if (text) out.push({ text });
  };
  let last = 0;
  for (const m of caption.matchAll(TOKEN)) {
    pushText(caption.slice(last, m.index));
    if (isIcon(m[1])) out.push({ icon: m[1] });
    last = m.index + m[0].length;
  }
  pushText(caption.slice(last));
  return out;
}

const attr = (v: unknown) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** An icon as an SVG of `size` pixels, drawn as Lucide draws it: strokes in `colour`, no fill. */
export function iconSvg(name: CaptionIcon, size: number, colour: string): Buffer {
  const body = captionIcons[name].map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${attr(v)}"`).join(' ')}/>`).join('');
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${attr(colour)}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`,
  );
}
