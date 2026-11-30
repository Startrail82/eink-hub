import sharp, { type Sharp } from 'sharp';
import exifReader from 'exif-reader';
import { AUTO, DEFAULT_PILL, autoPill, type PillStyle } from './pill.js';
import { iconSvg, splitCaption } from './icons.js';
import type { FitMode } from '../db/schema.js';
import type { ImageFormat } from '../device/drivers/types.js';
import { PALETTES, ditherToPalette, encodeBmp, indicesToRgb } from './dither.js';

export interface CropRect {
  /** Fractions (0..1) of the EXIF-oriented source image. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderOptions {
  /** Native panel size, portrait (e.g. 1200×1600). */
  width: number;
  height: number;
  /** Frame hung landscape: compose at height×width and rotate into the portrait buffer. */
  landscape: boolean;
  rotate: number;
  fit: FitMode;
  bg: string;
  crop?: CropRect | null;
  /** Text drawn in a label at the bottom-left, e.g. the photo's date. */
  caption?: string | null;
  /** Colours and opacity of the date label. */
  pill?: PillStyle;
  quality?: number;
  /** Baseline JPEG unless the frame asks for something else. */
  format?: ImageFormat;
}

export const formatExt = (f: ImageFormat = { type: 'jpeg' }) => (f.type === 'jpeg' ? 'jpg' : f.type);
export const formatMime = (ext: string) => (ext === 'jpg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : 'image/bmp');

export function targetSize(o: Pick<RenderOptions, 'width' | 'height' | 'landscape'>) {
  const w = Math.min(o.width, o.height);
  const h = Math.max(o.width, o.height);
  return o.landscape ? { w: h, h: w } : { w, h };
}

export function aspectKey(o: Pick<RenderOptions, 'width' | 'height' | 'landscape'>) {
  const { w, h } = targetSize(o);
  return `${w}x${h}`;
}

/**
 * Produce the JPEG the canvas expects: baseline (not progressive), 8-bit sRGB,
 * exactly the panel resolution, stored portrait.
 */
export async function renderForFrame(src: Buffer, o: RenderOptions): Promise<Buffer> {
  const { w: tw, h: th } = targetSize(o);
  const { data: oriented, info } = await sharp(src, { failOn: 'none' })
    .autoOrient()
    .toColourspace('srgb')
    .toBuffer({ resolveWithObject: true });

  let composed: Buffer;
  if (o.crop) {
    const left = clamp(Math.round(o.crop.x * info.width), 0, info.width - 1);
    const top = clamp(Math.round(o.crop.y * info.height), 0, info.height - 1);
    const width = clamp(Math.round(o.crop.w * info.width), 1, info.width - left);
    const height = clamp(Math.round(o.crop.h * info.height), 1, info.height - top);
    composed = await sharp(oriented)
      .extract({ left, top, width, height })
      .resize(tw, th, { fit: 'cover' })
      .toBuffer();
  } else if (o.fit === 'contain') {
    composed = await sharp(oriented).resize(tw, th, { fit: 'contain', background: o.bg }).toBuffer();
  } else if (o.fit === 'blur') {
    const backdrop = await sharp(oriented).resize(tw, th, { fit: 'cover' }).blur(45).modulate({ brightness: 0.92 }).toBuffer();
    const fg = await sharp(oriented).resize(tw, th, { fit: 'inside' }).toBuffer();
    composed = await sharp(backdrop).composite([{ input: fg, gravity: 'center' }]).toBuffer();
  } else {
    composed = await sharp(oriented).resize(tw, th, { fit: 'cover', position: sharp.strategy.attention }).toBuffer();
  }

  if (o.caption) composed = await addCaption(composed, o.caption, tw, th, o.pill ?? DEFAULT_PILL, !!o.format?.palette);

  let out = sharp(composed);
  if (o.landscape && o.rotate) out = out.rotate(o.rotate);
  out = out.flatten({ background: o.bg }).toColourspace('srgb');
  if (!o.format || (o.format.type === 'jpeg' && !o.format.palette)) {
    return out.jpeg({ quality: o.quality ?? 92, progressive: false, mozjpeg: false, chromaSubsampling: '4:4:4' }).toBuffer();
  }
  return encode(out, o.format, o.quality);
}

/**
 * Final encoding for frames that want PNG/BMP and/or hub-side dithering. Takes any sharp
 * pipeline already at the panel's size.
 */
async function encode(img: Sharp, f: ImageFormat, quality = 92): Promise<Buffer> {
  const { data: pixels, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let data: Buffer = pixels;
  const palette = f.palette ? PALETTES[f.palette] : null;
  if (palette) data = indicesToRgb(ditherToPalette(data, info.width, info.height, palette), palette);
  const raw = () => sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } });
  if (f.type === 'bmp') return encodeBmp(data, info.width, info.height, f.palette === 'bw');
  if (f.type === 'png') {
    // Exact palette colours survive quantisation when there are at most that many.
    return palette ? raw().png({ palette: true, colours: palette.length, dither: 0, compressionLevel: 9 }).toBuffer() : raw().png().toBuffer();
  }
  return raw().jpeg({ quality, progressive: false, mozjpeg: false, chromaSubsampling: '4:4:4' }).toBuffer();
}

/** Re-encode an already rendered JPEG (e.g. the welcome picture) for a frame's format. */
export async function convertRender(jpeg: Buffer, f: ImageFormat): Promise<Buffer> {
  if (f.type === 'jpeg' && !f.palette) return jpeg;
  return encode(sharp(jpeg).toColourspace('srgb'), f);
}

const escapeMarkup = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Rounded label bottom-left, white with dark text unless the Canvas chose other colours, or
 * "auto" ones taken from the picture under it. Solid colours dither cleanly on colour e-ink;
 * translucent ones turn into some noise. `plain`: the hub dithers to a palette, so an automatic
 * label stays white or black instead of a tint.
 */
async function addCaption(img: Buffer, caption: string, w: number, h: number, style: PillStyle, plain = false): Promise<Buffer> {
  const textPiece = (text: string, size: number, colour: string) =>
    sharp({
      text: { text: `<span foreground="${colour}">${escapeMarkup(text)}</span>`, font: `Inter,Arial,DejaVu Sans,Sans Semi-Bold ${size}`, dpi: 72, rgba: true },
    })
      .png()
      .toBuffer({ resolveWithObject: true });
  const pieces = splitCaption(caption);
  // Text and icons side by side, centred on one line, a space's width apart.
  const lineLabel = async (size: number, colour: string) => {
    if (pieces.length === 1 && 'text' in pieces[0]) return textPiece(pieces[0].text, size, colour);
    const drawn = await Promise.all(
      pieces.map((p) =>
        'text' in p ? textPiece(p.text, size, colour) : sharp(iconSvg(p.icon, Math.round(size * 1.15), colour)).png().toBuffer({ resolveWithObject: true }),
      ),
    );
    const gap = Math.round(size * 0.3);
    const width = Math.max(1, drawn.reduce((sum, d) => sum + d.info.width, 0) + gap * (drawn.length - 1));
    const height = Math.max(1, ...drawn.map((d) => d.info.height));
    let left = 0;
    const layers = drawn.map((d) => {
      const layer = { input: d.data, left, top: Math.round((height - d.info.height) / 2) };
      left += d.info.width + gap;
      return layer;
    });
    return sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(layers)
      .png()
      .toBuffer({ resolveWithObject: true });
  };
  const margin = Math.round(Math.min(w, h) * 0.04);
  let size = Math.max(14, Math.round(Math.min(w, h) * 0.032));
  let label = await lineLabel(size, style.text);
  // A long caption (date · city, country) must stay inside the pill: shrink the font to fit,
  // and if it is still too wide at the smallest size, cut the text at the pill's edge.
  const room = (s: number) => w - 2 * margin - 2 * Math.round(s * 0.75);
  if (label.info.width > room(size)) {
    const smaller = Math.max(10, Math.floor((size * room(size)) / label.info.width));
    if (smaller < size) {
      size = smaller;
      label = await lineLabel(size, style.text);
    }
  }
  const fit = async (l: typeof label) =>
    l.info.width > room(size)
      ? sharp(l.data).extract({ left: 0, top: 0, width: Math.max(1, room(size)), height: l.info.height }).png().toBuffer({ resolveWithObject: true })
      : l;
  label = await fit(label);
  const padX = Math.round(size * 0.75);
  const padY = Math.round(size * 0.45);
  const pillW = Math.min(w - 2 * margin, label.info.width + 2 * padX);
  const pillH = label.info.height + 2 * padY;
  const top = h - margin - pillH;
  let { bg, text } = style;
  if (bg === AUTO) {
    // The mean colour of the picture where the label goes decides it; the text is drawn again
    // in the colour that goes with it (same size, so the pill doesn't move).
    const { channels } = await sharp(img).extract({ left: margin, top, width: pillW, height: pillH }).removeAlpha().stats();
    ({ bg, text } = autoPill([channels[0].mean, channels[1].mean, channels[2].mean], plain));
    label = await fit(await lineLabel(size, text));
  }
  const pill = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pillW}" height="${pillH}"><rect width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${bg}" fill-opacity="${style.opacity / 100}"/></svg>`,
  );
  return sharp(img)
    .composite([
      { input: pill, left: margin, top },
      { input: label.data, left: margin + padX, top: top + padY },
    ])
    .toBuffer();
}

/** Small JPEG thumbnail for the web UI. */
export function thumbnail(src: Buffer, size = 480) {
  return sharp(src, { failOn: 'none' }).autoOrient().resize(size, size, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
}

export async function probeImage(src: Buffer) {
  const m = await sharp(src, { failOn: 'none' }).autoOrient().metadata();
  const exif = m.exif ? readExif(m.exif) : {};
  return { width: m.autoOrient?.width ?? m.width, height: m.autoOrient?.height ?? m.height, ...exif };
}

/**
 * When the photo was taken and where, from its EXIF block. The date is the original capture
 * time (not the last edit) read as wall-clock time, like Immich's localDateTime.
 */
export function readExif(raw: Buffer): { takenAt?: number; gps?: { latitude: number; longitude: number } } {
  let tags: ReturnType<typeof exifReader>;
  try {
    tags = exifReader(raw);
  } catch {
    return {};
  }
  const date = tags.Photo?.DateTimeOriginal ?? tags.Photo?.DateTimeDigitized ?? tags.Image?.DateTime;
  const takenAt = date instanceof Date && Number.isFinite(date.getTime()) ? date.getTime() : undefined;
  const g = tags.GPSInfo;
  const deg = (v: unknown) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v[0] + v[1] / 60 + v[2] / 3600 : NaN);
  const latitude = deg(g?.GPSLatitude) * (g?.GPSLatitudeRef === 'S' ? -1 : 1);
  const longitude = deg(g?.GPSLongitude) * (g?.GPSLongitudeRef === 'W' ? -1 : 1);
  // 0,0 is what some apps write when they have no fix.
  const gps = Number.isFinite(latitude) && Number.isFinite(longitude) && (latitude !== 0 || longitude !== 0) ? { latitude, longitude } : undefined;
  return { ...(takenAt !== undefined ? { takenAt } : {}), ...(gps ? { gps } : {}) };
}

/** True if the JPEG uses a baseline (SOF0/SOF1) frame rather than progressive (SOF2). */
export function isBaselineJpeg(buf: Buffer): boolean {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return false;
  let i = 2;
  while (i + 4 < buf.length) {
    if (buf[i] !== 0xff) return false;
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc1) return true;
    if (marker === 0xc2) return false;
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return false;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}
