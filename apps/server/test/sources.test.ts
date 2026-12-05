import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-sources-'));

const { collectionTypes, dynamicSources, fillsCollections, isCollectionType, sourceOf } = await import('../src/lib/sources/index.js');

describe('dynamic sources', () => {
  it('decide which collection types exist', () => {
    expect(isCollectionType('manual')).toBe(true);
    expect(isCollectionType('ai')).toBe(true);
    expect(isCollectionType('nonsense')).toBe(false);
    expect(isCollectionType(undefined)).toBe(false);
  });

  it('own every collection type except the manual one, each by exactly one source', () => {
    for (const type of collectionTypes()) {
      const owners = dynamicSources().filter((s) => s.types.includes(type));
      expect(owners, type).toHaveLength(type === 'manual' ? 0 : 1);
    }
    expect(sourceOf('manual')).toBeUndefined();
  });

  it('have their own id, and a way to generate when they are generated', () => {
    const ids = dynamicSources().map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of dynamicSources()) {
      if (!fillsCollections(s)) continue;
      if (s.generated) expect(s.pregenerate, s.id).toBeTypeOf('function');
      else expect(s.isDue, s.id).toBeTypeOf('function');
    }
  });

  it('split what they can do: Uploads only picks, AI only fills, Immich does both', () => {
    const by = (id: string) => dynamicSources().find((s) => s.id === id)!;
    expect([!!by('uploads').pick, fillsCollections(by('uploads'))]).toEqual([true, false]);
    expect([!!by('ai').pick, fillsCollections(by('ai'))]).toEqual([false, true]);
    expect([!!by('immich').pick, fillsCollections(by('immich'))]).toEqual([true, true]);
    for (const s of dynamicSources()) expect(s.pick || fillsCollections(s), s.id).toBeTruthy();
  });

  it('say which collections are made on demand for the Canvas', () => {
    expect(sourceOf('ai')?.generated).toBe(true);
    expect(sourceOf('weather')?.generated).toBe(true);
    expect(sourceOf('immich_album')?.generated).toBeFalsy();
  });
});

describe('preparing a collection before a Canvas change', () => {
  it('never waits for a source that makes pictures', async () => {
    const { openDb, schema } = await import('../src/db/index.js');
    const { prepareCollection } = await import('../src/lib/collections.js');
    const ai = sourceOf('ai')!;
    const db = openDb(path.join(process.env.DATA_DIR!, 'prepare.db'));
    const ctx = { db, log: { warn: () => {}, info: () => {}, error: () => {} } } as never;
    const refresh = vi.spyOn(ai, 'refresh').mockImplementation(() => new Promise<void>(() => {}));
    ai.isDue = () => true;
    try {
      const c = db.insert(schema.collections).values({ name: 'AI', type: 'ai', config: {}, createdAt: Date.now() }).returning().get();
      await prepareCollection(ctx, c.id);
      expect(refresh).not.toHaveBeenCalled();
    } finally {
      delete ai.isDue;
      refresh.mockRestore();
    }
  });
});
