import { getSetting, setSetting, type DB } from '../../db/index.js';

/** The Unsplash Access Key saved in Settings > Photo sources, or none. */
export const unsplashKey = (db: DB) => getSetting(db, 'unsplash.accessKey') ?? '';

export function saveUnsplashKey(db: DB, key: string) {
  setSetting(db, 'unsplash.accessKey', key.trim());
}
