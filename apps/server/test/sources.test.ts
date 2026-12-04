import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-sources-'));

const { collectionTypes } = await import('../src/db/schema.js');
const { dynamicSources, sourceOf } = await import('../src/lib/sources/index.js');

describe('dynamic sources', () => {
  it('own every collection type except the manual one, each by exactly one source', () => {
    for (const type of collectionTypes) {
      const owners = dynamicSources().filter((s) => s.types.includes(type));
      expect(owners, type).toHaveLength(type === 'manual' ? 0 : 1);
    }
    expect(sourceOf('manual')).toBeUndefined();
  });

  it('have their own id, and a way to generate when they are generated', () => {
    const ids = dynamicSources().map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of dynamicSources()) {
      if (s.generated) expect(s.pregenerate, s.id).toBeTypeOf('function');
      else expect(s.isDue, s.id).toBeTypeOf('function');
    }
  });

  it('say which collections are made on demand for the Canvas', () => {
    expect(sourceOf('ai')?.generated).toBe(true);
    expect(sourceOf('weather')?.generated).toBe(true);
    expect(sourceOf('immich_album')?.generated).toBeFalsy();
  });
});
