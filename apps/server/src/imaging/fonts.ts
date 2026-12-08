import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Manrope, the web app's typeface, for text drawn on pictures (captions, plates, the welcome
 * picture). Shipped with the server (SIL OFL, see assets/fonts/OFL.txt) so a render looks the same
 * in the container, on a developer's machine and in the tests. Scripts it doesn't cover (Chinese,
 * Japanese, Korean) fall back to the system's fonts (Noto CJK in the container).
 */
export const FONT_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'fonts', 'Manrope.ttf');

export type FontWeight = 'Regular' | 'Medium' | 'Semi-Bold' | 'Bold';

/** A Pango font description: Manrope first, then fallbacks for missing characters. */
export const font = (weight: FontWeight, size: number) => `Manrope,Noto Sans CJK JP,DejaVu Sans,Sans ${weight === 'Regular' ? '' : `${weight} `}${size}`;
