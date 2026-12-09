import { getSetting, setSetting, type DB } from '../../db/index.js';
import { DEMO_KEY } from './client.js';

/** The NASA API key saved in Settings > Photo sources, or none. */
export const apodOwnKey = (db: DB) => getSetting(db, 'apod.apiKey') ?? '';

/** The key to call NASA with: the one saved, else NASA's shared DEMO_KEY. */
export const apodApiKey = (db: DB) => apodOwnKey(db) || DEMO_KEY;

export function saveApodKey(db: DB, key: string) {
  setSetting(db, 'apod.apiKey', key.trim());
}
