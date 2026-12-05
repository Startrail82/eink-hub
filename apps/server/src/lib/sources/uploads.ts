import type { DynamicSource } from './index.js';

/**
 * Your own uploads: pictures you put on the hub yourself. They only ever land in hand-picked
 * collections, so this source has no automatic collection type and nothing to refresh: it just lets
 * you browse the uploads and pick some (`GET /api/images?origin=uploads`).
 */
export const uploadsSource: DynamicSource = {
  id: 'uploads',
  types: [],
  pick: true,
  async refresh() {},
};
