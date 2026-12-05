import type { Source } from './index.js';

/**
 * Your own uploads: pictures you put on the hub yourself. It only browses: it fills no automatic
 * collection, you pick pictures from it for a hand-picked collection (`manual`).
 */
export const uploadsSource: Source = {
  id: 'uploads',
  browse: true,
};
