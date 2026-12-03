import type { Frame } from '../db/schema.js';

/** Known E Ink panels: diagonal in inches and native resolution (short × long side). */
const PANELS = [
  { diagonal: 7.3, width: 480, height: 800 },
  { diagonal: 13.3, width: 1200, height: 1600 },
  { diagonal: 28.5, width: 2160, height: 3060 },
  { diagonal: 31.5, width: 1440, height: 2560 },
] as const;

const BY_RESOLUTION: Record<string, number> = Object.fromEntries(PANELS.map((p) => [`${p.width}x${p.height}`, p.diagonal]));

/**
 * Physical screen diagonal in inches, from what the frame tells us about itself:
 * the panel part number ("EL133UF1" → 13.3), the size in the model name ('AI Art Frame 7.3"'),
 * or a known resolution. Null when nothing matches; the user can then set it by hand.
 */
export function inferDiagonal(f: Pick<Frame, 'model' | 'width' | 'height'>): number | null {
  const model = f.model ?? '';
  // E Ink part numbers carry tenths of an inch: EL073… = 7.3", EL133… = 13.3", EL285… = 28.5".
  const part = /EL(\d{3})/i.exec(model);
  if (part) return Number(part[1]) / 10;
  const inches = /(\d{1,2}(?:\.\d)?)\s*(?:"|''|″|in\b|inch)/i.exec(model);
  if (inches) return Number(inches[1]);
  const short = Math.min(f.width, f.height);
  const long = Math.max(f.width, f.height);
  return BY_RESOLUTION[`${short}x${long}`] ?? null;
}

/** Native resolution (short × long side) of a known panel size, or null for an unknown one. */
export function resolutionForDiagonal(d: number | null | undefined): { width: number; height: number } | null {
  const p = d == null ? undefined : PANELS.find((x) => x.diagonal === d);
  return p ? { width: p.width, height: p.height } : null;
}

/**
 * The resolution the device itself reported on its last contact (short × long side), or null.
 * BLOOMIN8 keeps its /deviceInfo there; Open Frame and TRMNL store what each poll says.
 */
export function reportedResolution(f: Pick<Frame, 'lastInfo'>): { width: number; height: number } | null {
  const w = Number(f.lastInfo?.width);
  const h = Number(f.lastInfo?.height);
  return w > 0 && h > 0 ? { width: Math.min(w, h), height: Math.max(w, h) } : null;
}
