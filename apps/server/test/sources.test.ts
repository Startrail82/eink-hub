import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-sources-'));
process.env.AUTH_DISABLED = 'true';

const { collectionTypes, fillOf, isCollectionType, sourceOf, sources, typesOf } = await import('../src/lib/sources/index.js');

describe('dynamic sources', () => {
  it('decide which collection types exist', () => {
    expect(isCollectionType('manual')).toBe(true);
    expect(isCollectionType('ai')).toBe(true);
    expect(isCollectionType('nonsense')).toBe(false);
    expect(isCollectionType(undefined)).toBe(false);
  });

  it('own every collection type except the manual one, each by exactly one source', () => {
    for (const type of collectionTypes()) {
      const owners = sources().filter((s) => typesOf(s).includes(type));
      expect(owners, type).toHaveLength(type === 'manual' ? 0 : 1);
    }
    expect(sourceOf('manual')).toBeUndefined();
  });

  it('have their own id, and a way to generate when they are generated', () => {
    const ids = sources().map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of sources().flatMap((s) => (s.fill ? [s.fill] : []))) {
      if (f.generated) expect(f.pregenerate).toBeTypeOf('function');
      else expect(f.isDue).toBeTypeOf('function');
    }
  });

  it('can fill collections, browse single pictures, or both, and always do something', () => {
    const by = (id: string) => sources().find((s) => s.id === id)!;
    expect([!!by('uploads').browse, !!by('uploads').fill]).toEqual([true, false]);
    expect([!!by('ai').browse, !!by('ai').fill]).toEqual([false, true]);
    expect([!!by('immich').browse, !!by('immich').fill]).toEqual([true, true]);
    expect([!!by('apod').browse, !!by('apod').fill]).toEqual([false, true]);
    expect([!!by('commons').browse, !!by('commons').fill]).toEqual([false, true]);
    expect([!!by('unsplash').browse, !!by('unsplash').fill]).toEqual([false, true]);
    expect([!!by('gphotos').browse, !!by('gphotos').fill]).toEqual([false, true]);
    for (const s of sources()) expect(s.browse || s.fill, s.id).toBeTruthy();
  });

  it('keep manual a collection type, not a source', () => {
    expect(sourceOf('manual')).toBeUndefined();
    expect(collectionTypes()[0]).toBe('manual');
    expect(sources().some((s) => s.id === 'manual')).toBe(false);
  });

  it('say which collections are made on demand for the Canvas', () => {
    expect(fillOf('ai')?.generated).toBe(true);
    expect(fillOf('immich_album')?.generated).toBeFalsy();
    expect(fillOf('apod')?.generated).toBeFalsy();
    expect(fillOf('commons')?.generated).toBeFalsy();
    expect(fillOf('unsplash')?.generated).toBeFalsy();
    expect(fillOf('gphotos')?.generated).toBeFalsy();
  });
});

describe('preparing a collection before a Canvas change', () => {
  it('never waits for a source that makes pictures', async () => {
    const { openDb, schema } = await import('../src/db/index.js');
    const { prepareCollection } = await import('../src/lib/collections.js');
    const ai = fillOf('ai')!;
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

describe('GET /api/sources', () => {
  it('lists every source with what it can do, its collection types and whether it is set up', async () => {
    const { buildApp } = await import('../src/app.js');
    const { openDb } = await import('../src/db/index.js');
    const { app } = await buildApp(openDb(path.join(process.env.DATA_DIR!, 'api.db')), { logger: false });
    try {
      const list = (await app.inject({ url: '/api/sources' })).json() as { id: string; capabilities: string[]; collectionTypes: string[]; configured: boolean }[];
      const by = Object.fromEntries(list.map((s) => [s.id, s]));
      expect(list.map((s) => s.id)).toEqual(['uploads', 'immich', 'gphotos', 'apod', 'commons', 'unsplash', 'ai', 'weather']);
      // In the order Settings shows them: every group together, the groups in their order.
      expect(list.map((s) => s.group)).toEqual(['yours', 'yours', 'yours', 'web', 'web', 'web', 'hub', 'hub']);
      expect(by.uploads).toEqual({ id: 'uploads', group: 'yours', capabilities: ['browse'], collectionTypes: [], enabled: true, configured: true });
      expect(by.immich.capabilities).toEqual(['browse', 'fill']);
      expect(by.immich.collectionTypes).toContain('immich_album');
      expect(by.immich.configured).toBe(false);
      expect(by.ai).toMatchObject({ capabilities: ['fill'], collectionTypes: ['ai'], enabled: true, configured: false });
      // Ready without a key of its own: NASA's DEMO_KEY.
      expect(by.apod).toEqual({ id: 'apod', group: 'web', capabilities: ['fill'], collectionTypes: ['apod'], enabled: true, configured: true });
      // The feed needs no key.
      expect(by.commons).toEqual({ id: 'commons', group: 'web', capabilities: ['fill'], collectionTypes: ['commons'], enabled: true, configured: true });
      // Not ready until an Access Key is saved.
      expect(by.unsplash).toEqual({ id: 'unsplash', group: 'web', capabilities: ['fill'], collectionTypes: ['unsplash'], enabled: true, configured: false });
      // A public album needs no key.
      expect(by.gphotos).toEqual({ id: 'gphotos', group: 'yours', capabilities: ['fill'], collectionTypes: ['gphotos'], enabled: true, configured: true });
      expect(by.weather).toEqual({ id: 'weather', group: 'hub', capabilities: ['fill'], collectionTypes: ['weather'], enabled: true, configured: true });
    } finally {
      await app.close();
    }
  });
});
