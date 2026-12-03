import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-gallery-thumbs-'));

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { ownImageIds } = await import('../src/lib/images.js');

const db = (ensureDirs(), openDb(config.dbPath));

describe('ownImageIds', () => {
  it('only maps files this hub rendered, for pictures still in the library', async () => {
    const img = db.insert(schema.images).values({ source: 'local', filePath: 'local/a.jpg', createdAt: 1 }).returning().get();
    const ours = 'abcdef0123' + '4'.repeat(30);
    const gone = 'fedcba9876' + '5'.repeat(30);
    fs.writeFileSync(path.join(config.cacheDir, `${ours}.jpg`), '');
    fs.writeFileSync(path.join(config.cacheDir, `${gone}.jpg`), '');

    const names = [
      `h${img.id}_abcdef0123_P.jpg`, // ours
      `h${img.id}_0000000000_L.jpg`, // same id, but another hub's render
      `h999_fedcba9876_P.jpg`, // our render, picture since deleted
      'IMG_0042.jpg', // from the vendor's app
      'welcome_abcdef0123_P.jpg', // not a library picture
    ];
    const ids = await ownImageIds(db, names);
    expect(Object.fromEntries(ids)).toEqual({
      [names[0]]: img.id,
      [names[1]]: null,
      [names[2]]: null,
      [names[3]]: null,
      [names[4]]: null,
    });
  });
});
