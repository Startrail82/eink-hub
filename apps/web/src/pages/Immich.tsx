import { createContext, useContext, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCheck, RectangleHorizontal, RectangleVertical, Heart, History, Search, Flower, Users, Images, Plus, Send, FolderPlus } from 'lucide-react';
import { api, immichThumb, type Collection, type CollectionType, type ImmichAssetLite } from '../lib/api';
import { useAction, useImmichStatus } from '../lib/hooks';
import { useIsAdmin } from '../lib/me';
import { useI18n } from '../i18n';
import { PhotoGrid } from '../components/PhotoGrid';
import { SendDialog } from '../components/SendDialog';
import { Button, Empty, Segmented, Spinner, cx, inputClass, useStayInStep } from '../components/ui';
import { ErrorDetail } from '../components/ErrorDetail';

type Tab = 'albums' | 'people' | 'favorites' | 'memories' | 'search';
type SearchBody = { kind: 'smart' | 'metadata'; query?: string; albumId?: string; personIds?: string[]; favorites?: boolean; all?: boolean };

/** One source's pictures, page after page (`GET /api/sources/:id/items`). */
export function useSourceItems(source: string, query: Record<string, string> | null) {
  return useInfiniteQuery({
    queryKey: ['sources', source, 'items', query],
    enabled: !!query,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      api.get<{ items: ImmichAssetLite[]; nextPage: number | null }>(`/api/sources/${source}/items?${new URLSearchParams({ ...query, page: String(pageParam) })}`),
    getNextPageParam: (last) => last.nextPage ?? undefined,
  });
}

/** What Immich understands of a search: the generic query of its source. */
function immichQuery(body: SearchBody | null): Record<string, string> | null {
  if (!body) return null;
  return {
    ...(body.kind === 'smart' ? { q: body.query ?? '' } : { kind: 'metadata' }),
    ...(body.albumId ? { albumId: body.albumId } : {}),
    ...(body.personIds?.length ? { personIds: body.personIds.join(',') } : {}),
    ...(body.favorites ? { favorites: '1' } : {}),
    ...(body.all ? { all: '1' } : {}),
  };
}

function useAssetSearch(body: SearchBody | null) {
  return useSourceItems('immich', immichQuery(body));
}

/**
 * What picking pictures does where a source's browser is shown: make a new collection of them, or
 * add them to the one being edited. `onSynced` is only there when a synced collection may be made.
 */
export interface Picking {
  /** The chosen pictures (source ids), and a name that fits what was being looked at. */
  onPick: (ids: string[], suggestedName: string) => void;
  /** The text of the button, for this many pictures. */
  pickLabel: (n: number) => string;
  busy?: boolean;
  onSynced?: (c: Collection) => void;
}
const PickingContext = createContext<Picking | null>(null);
const usePicking = () => useContext(PickingContext)!;

/** Creates a dynamic (auto-synced) collection from an Immich source; only when making a new collection. */
function SyncButton({ type, config, defaultName, label }: { type: CollectionType; config: Record<string, unknown>; defaultName: string; label?: string }) {
  const { t, tn } = useI18n();
  const { onSynced } = usePicking();
  const create = useAction(() => api.post<Collection>('/api/collections', { name: defaultName, type, config }), {
    success: (c) => tn('immich.collection_created', c.itemCount, { name: c.name }),
    invalidate: [['collections']],
  });
  if (!onSynced) return null;
  return (
    <Button variant="primary" icon={<Plus className="size-4" />} loading={create.isPending} onClick={() => create.mutate(undefined, { onSuccess: onSynced })}>
      {label ?? t('immich.create_synced')}
    </Button>
  );
}

/** Pictures of a source, to look at, send to a Canvas, or pick for a hand-picked collection. */
export function AssetBrowser({
  source = 'immich',
  assets,
  loadMore,
  hasMore,
  loading,
  header,
  name = '',
}: {
  source?: string;
  assets: ImmichAssetLite[];
  loadMore?: () => void;
  hasMore?: boolean;
  loading?: boolean;
  header?: ReactNode;
  /** A name for a collection made of these pictures. */
  name?: string;
}) {
  const { t, tn } = useI18n();
  const picking = usePicking();
  const [selected, setSelected] = useState(new Set<string>());
  const [sendImageId, setSendImageId] = useState<number | null>(null);
  const importOne = useAction((id: string) => api.post<{ imageIds: number[] }>(`/api/sources/${source}/import`, { ids: [id] }), { invalidate: [['images']] });

  const open = (id: string) => importOne.mutate(id, { onSuccess: (r) => setSendImageId(r.imageIds[0]) });
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const selectAll = () => setSelected(new Set(assets.map((a) => a.id)));

  return (
    <div>
      {header}
      {selected.size === 0 && assets.length > 1 && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-xs text-muted">{t('sources.pick_hint')}</p>
          <Button size="sm" variant="ghost" icon={<CheckCheck className="size-4" />} onClick={selectAll}>
            {t('immich.select_all', { n: assets.length })}
          </Button>
        </div>
      )}
      {selected.size > 0 && (
        <div className="sticky top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-3xl bg-ink px-5 py-2.5 text-paper shadow-lift sm:rounded-full">
          <span className="text-sm font-semibold">{tn('common.selected', selected.size)}</span>
          <div className="flex flex-wrap gap-2">
            {selected.size < assets.length && (
              <Button size="sm" variant="ghost" className="text-paper" onClick={selectAll}>
                {t('immich.all')}
              </Button>
            )}
            {selected.size === 1 && (
              <Button size="sm" icon={<Send className="size-3.5" />} onClick={() => open([...selected][0])}>
                {t('device.show')}
              </Button>
            )}
            <Button size="sm" icon={<FolderPlus className="size-3.5" />} loading={picking.busy} onClick={() => picking.onPick([...selected], name)}>
              {picking.pickLabel(selected.size)}
            </Button>
            <Button size="sm" variant="ghost" className="text-paper" onClick={() => setSelected(new Set())}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      )}
      {loading ? (
        <Spinner />
      ) : assets.length ? (
        <PhotoGrid items={assets.map((a) => ({ key: a.id, src: a.thumb ?? immichThumb(a.id), label: a.name }))} selected={selected} onToggle={toggle} onOpen={open} />
      ) : (
        <Empty icon={<Images className="size-6" />} title={t('immich.no_photos')} />
      )}
      {hasMore && (
        <div className="mt-6 flex justify-center">
          <Button onClick={loadMore}>{t('immich.load_more')}</Button>
        </div>
      )}
      {importOne.isPending && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/10">
          <Spinner className="size-8" />
        </div>
      )}
      <SendDialog imageId={sendImageId} open={sendImageId !== null} onClose={() => setSendImageId(null)} />
    </div>
  );
}

function SearchResults({ body, header, name }: { body: SearchBody; header?: ReactNode; name: string }) {
  const q = useAssetSearch(body);
  const assets = q.data?.pages.flatMap((p) => p.items) ?? [];
  return <AssetBrowser assets={assets} loading={q.isLoading} hasMore={q.hasNextPage} loadMore={() => q.fetchNextPage()} header={header} name={name} />;
}

type OrientationFilter = 'all' | 'landscape' | 'portrait';

function AlbumView({ album, onBack }: { album: { id: string; name: string }; onBack: () => void }) {
  const { t, tn } = useI18n();
  const [filter, setFilter] = useState<OrientationFilter>('all');
  const q = useAssetSearch({ kind: 'metadata', albumId: album.id, all: true });
  const all = q.data?.pages.flatMap((p) => p.items) ?? [];
  const count = (o: OrientationFilter) => (o === 'all' ? all.length : all.filter((a) => a.orientation === o).length);
  const assets = filter === 'all' ? all : all.filter((a) => a.orientation === filter);
  return (
    <AssetBrowser
      key={filter}
      assets={assets}
      loading={q.isLoading}
      name={album.name}
      header={
        <div className="mb-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
              <ArrowLeft className="size-4" /> {album.name}
            </button>
            <SyncButton
              type="immich_album"
              config={{ albumId: album.id, orientation: filter }}
              defaultName={filter === 'all' ? album.name : `${album.name} · ${t(`immich.${filter}_lc`)}`}
              label={filter === 'all' ? undefined : t('immich.create_filtered', { what: t(`immich.${filter}_lc`) })}
            />
          </div>
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: <span className="inline-flex items-center gap-1.5"><Images className="size-3.5" />{t('immich.all')} · {count('all')}</span> },
              { value: 'landscape', label: <span className="inline-flex items-center gap-1.5"><RectangleHorizontal className="size-3.5" />{t('immich.landscape')} · {count('landscape')}</span> },
              { value: 'portrait', label: <span className="inline-flex items-center gap-1.5"><RectangleVertical className="size-3.5" />{t('immich.portrait')} · {count('portrait')}</span> },
            ]}
            className="max-w-full overflow-x-auto scrollbar-none"
          />
          {filter !== 'all' && (
            <p className="text-xs text-muted">
              {t('immich.filter_hint', { what: t(`immich.${filter}_lc`) })}
            </p>
          )}
        </div>
      }
    />
  );
}

function Albums() {
  const { t, tn } = useI18n();
  const albums = useQuery({ queryKey: ['immich', 'albums'], queryFn: () => api.get<{ id: string; name: string; count: number; thumbAssetId: string | null }[]>('/api/immich/albums') });
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  const ref = useStayInStep(open?.id);
  // Keeps its height while the album loads, so the dialog does not jump to the top.
  if (open)
    return (
      <div ref={ref} className="min-h-[calc(92dvh-4rem)]">
        <AlbumView album={open} onBack={() => setOpen(null)} />
      </div>
    );
  if (albums.isLoading) return <Spinner />;
  return (
    <div ref={ref} className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
      {albums.data?.map((a) => (
        <button key={a.id} className="group text-left" onClick={() => setOpen(a)}>
          <div className="aspect-square overflow-hidden rounded-3xl bg-surface-2">
            {a.thumbAssetId && <img src={immichThumb(a.thumbAssetId)} alt="" className="size-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />}
          </div>
          <h3 className="mt-2.5 truncate font-bold">{a.name}</h3>
          <p className="text-[13px] text-muted">{tn('device.items', a.count)}</p>
        </button>
      ))}
    </div>
  );
}

function People() {
  const { t, tn } = useI18n();
  const people = useQuery({ queryKey: ['immich', 'people'], queryFn: () => api.get<{ id: string; name: string }[]>('/api/immich/people') });
  const [ids, setIds] = useState<string[]>([]);
  if (people.isLoading) return <Spinner />;
  const names = people.data?.filter((p) => ids.includes(p.id)).map((p) => p.name || t('immich.unnamed')) ?? [];
  return (
    <div className="space-y-6">
      <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-none">
        {people.data?.map((p) => (
          <button
            key={p.id}
            onClick={() => setIds((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))}
            className="flex w-20 shrink-0 flex-col items-center gap-1.5"
          >
            <img
              src={`/api/immich/people/${p.id}/thumbnail`}
              alt=""
              loading="lazy"
              className={cx('size-16 rounded-full object-cover ring-offset-2 ring-offset-paper transition', ids.includes(p.id) ? 'ring-3 ring-accent' : 'ring-0')}
            />
            <span className="w-full truncate text-center text-xs font-semibold">{p.name || '—'}</span>
          </button>
        ))}
      </div>
      {ids.length > 0 ? (
        <SearchResults
          body={{ kind: 'metadata', personIds: ids }}
          name={names.join(t('immich.and'))}
          header={
            <div className="mb-5 flex justify-end">
              <SyncButton type="immich_person" config={{ personIds: ids }} defaultName={names.join(t('immich.and'))} />
            </div>
          }
        />
      ) : (
        <p className="text-sm text-muted">{t('immich.people_hint')}</p>
      )}
    </div>
  );
}

function Memories() {
  const { t, tn } = useI18n();
  const memories = useQuery({
    queryKey: ['immich', 'memories'],
    queryFn: () => api.get<{ id: string; year?: number; assets: ImmichAssetLite[] }[]>('/api/immich/memories'),
  });
  const assets = memories.data?.flatMap((m) => m.assets) ?? [];
  return (
    <AssetBrowser
      assets={assets}
      loading={memories.isLoading}
      name={t('collectionType.immich_memories')}
      header={
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {memories.data?.length
              ? t('immich.on_this_day', { years: memories.data.map((m) => m.year).filter(Boolean).join(', ') })
              : t('immich.no_memories')}
          </p>
          <SyncButton type="immich_memories" config={{}} defaultName={t('collectionType.immich_memories')} />
        </div>
      }
    />
  );
}

function SmartSearch() {
  const { t, tn } = useI18n();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(input.trim());
        }}
        className="relative"
      >
        <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
        <input className={cx(inputClass, 'h-12 pl-11')} placeholder={t('immich.search_placeholder')} value={input} onChange={(e) => setInput(e.target.value)} />
      </form>
      {query ? (
        <SearchResults
          body={{ kind: 'smart', query }}
          name={query}
          header={
            <div className="mb-5 flex justify-end">
              <SyncButton type="immich_smart" config={{ query, limit: 150 }} defaultName={query} />
            </div>
          }
        />
      ) : (
        <p className="text-sm text-muted">{t('immich.search_hint')}</p>
      )}
    </div>
  );
}

/**
 * The Immich source: look through the server, then make a synced collection of what you find or
 * pick single photos (`picking` says what picking does).
 */
export function ImmichSource({ picking }: { picking: Picking }) {
  const { t } = useI18n();
  const status = useImmichStatus();
  const admin = useIsAdmin();
  const [tab, setTab] = useState<Tab>('albums');

  if (status.isLoading) return <Spinner />;
  if (!status.data?.configured || !status.data.ok)
    return (
      <Empty icon={<Flower className="size-6" />} title={t(status.data?.configured ? 'immich.cannot_connect' : 'immich.connect')}>
        <p>{status.data?.error ?? t('immich.connect_hint')}</p>
        <ErrorDetail detail={status.data?.detail} className="mt-2" />
        {admin ? (
          <Link to="/settings?tab=sources" className="mt-4 inline-block font-semibold text-accent">
            {t('immich.go_settings')} →
          </Link>
        ) : (
          <p className="mt-4 text-sm">{t('sources.ask_admin')}</p>
        )}
      </Empty>
    );

  return (
    <PickingContext.Provider value={picking}>
      <p className="mb-4 text-[13px] text-muted">{t('immich.connected_as', { user: status.data.user?.name || status.data.user?.email || '' })}</p>
      <Segmented
        value={tab}
        onChange={setTab}
        className="mb-6 max-w-full overflow-x-auto scrollbar-none"
        options={[
          { value: 'albums', label: <span className="inline-flex items-center gap-1.5"><Images className="size-3.5" />{t('immich.albums')}</span> },
          { value: 'people', label: <span className="inline-flex items-center gap-1.5"><Users className="size-3.5" />{t('immich.people')}</span> },
          { value: 'favorites', label: <span className="inline-flex items-center gap-1.5"><Heart className="size-3.5" />{t('immich.favorites')}</span> },
          { value: 'memories', label: <span className="inline-flex items-center gap-1.5"><History className="size-3.5" />{t('immich.memories')}</span> },
          { value: 'search', label: <span className="inline-flex items-center gap-1.5"><Search className="size-3.5" />{t('immich.search')}</span> },
        ]}
      />
      {tab === 'albums' && <Albums />}
      {tab === 'people' && <People />}
      {tab === 'favorites' && (
        <SearchResults
          body={{ kind: 'metadata', favorites: true }}
          name={t('immich.favorites')}
          header={
            <div className="mb-5 flex justify-end">
              <SyncButton type="immich_favorites" config={{}} defaultName={t('immich.favorites')} />
            </div>
          }
        />
      )}
      {tab === 'memories' && <Memories />}
      {tab === 'search' && <SmartSearch />}
    </PickingContext.Provider>
  );
}

