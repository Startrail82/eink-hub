import type { DB } from '../db/index.js';

/** Task-3 sending (web push + webhook) goes here. */
export async function notifyBatteryLow(db: DB, frameId: number, level: number): Promise<void> {}
