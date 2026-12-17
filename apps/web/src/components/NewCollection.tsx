import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCheck, FolderPlus, Flower, ImagePlus, Images, Landmark, Sparkles, Telescope, CloudSun, Camera, Album } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, thumbUrl, type Collection, type Image, type SourceInfo } from '../lib/api';
import { useI18n, type MsgKey } from '../i18n';
import { useAction, useCollections, useSources } from '../lib/hooks';
import { useIsAdmin } from '../lib/me';
import { AiCollectionForm } from './AiCollection';
import { ApodCollectionForm } from './ApodCollection';
import { CommonsCollectionForm } from './CommonsCollection';
import { UnsplashCollectionForm } from './UnsplashCollection';
import { GooglePhotosCollectionForm } from './GooglePhotosCollection';
import { WeatherReportForm } from './WeatherReport';
import { ImmichSource, type Picking } from '../pages/Immich';
import { UploadsSource } from '../pages/Uploads';
import { CollectionGrid } from '../pages/Library';
import { PhotoGrid } from './PhotoGrid';
import { Button, Empty, Field, Modal, OptionCard, Spinner, inputClass, followStep, useStayInStep, useToast } from './ui';

/**
 * The sources this web app has a form for. They are offered in the order `GET /api/sources` lists
 * them; a source the server adds also needs its entry here (and its form below) to be offered.
 */
const cards: Record<
  string,
  // `row`: a different name and hint for the source's row in Settings → Photo sources, when the
  // source is more than the collection its card makes (the weather also feeds labels and prompts).
  { icon: ReactNode; title: MsgKey | null; name?: string; hint: MsgKey; browse: boolean; wide?: boolean; row?: { title: MsgKey; hint: MsgKey } }
> = {
  uploads: { icon: <ImagePlus className="size-6" />, title: 'sources.name.uploads', hint: 'sources.card_uploads', browse: true },
  immich: { icon: <Flower className="size-6" />, title: null, name: 'Immich', hint: 'sources.card_immich', browse: true },
  ai: { icon: <Sparkles className="size-6" />, title: 'library.ai', hint: 'sources.card_ai', browse: false },
  apod: { icon: <Telescope className="size-6" />, title: null, name: 'NASA APOD', hint: 'sources.card_apod', browse: false },
  commons: { icon: <Landmark className="size-6" />, title: null, name: 'Wikimedia Commons', hint: 'sources.card_commons', browse: false },
  unsplash: { icon: <Camera className="size-6" />, title: null, name: 'Unsplash', hint: 'sources.card_unsplash', browse: false },
  gphotos: { icon: <Album className="size-6" />, title: null, name: 'Google Photos', hint: 'sources.card_gphotos', browse: false },
  weather: {
    icon: <CloudSun className="size-6" />,
    title: 'weather.report_title',
    hint: 'sources.card_weather',
    browse: false,
    wide: true,
    row: { title: 'weather.title', hint: 'sources.row_weather' },
  },
};

/** A source's icon and name, as the source cards show them; its name and hint in Settings → Photo sources. */
export const sourceIcon = (id: string) => cards[id]?.icon;
export const sourceName = (id: string, t: (k: MsgKey) => string) => (cards[id]?.title ? t(cards[id].title!) : (cards[id]?.name ?? id));
export const sourceRowName = (id: string, t: (k: MsgKey) => string) => (cards[id]?.row ? t(cards[id].row!.title) : sourceName(id, t));
export const sourceRowHint = (id: string, t: (k: MsgKey) => string) => (cards[id] ? t(cards[id].row?.hint ?? cards[id].hint) : '');

/** A source can be chosen when the admin left it on and it is set up. */
const usable = (s: SourceInfo) => s.enabled && s.configured;

/**
 * The sources to offer: those the server has and this app knows. The usable ones can be chosen. An
 * admin also sees the others, greyed out (turned off, or not set up), to know what Settings can add;
 * anyone else does not see them at all.
 */
function useOffered(browseOnly: boolean) {
  const sources = useSources();
  const admin = useIsAdmin();
  const list = (sources.data ?? []).filter((s) => cards[s.id] && (!browseOnly || cards[s.id].browse));
  return { loading: sources.isLoading, ready: list.filter(usable), unavailable: admin ? list.filter((s) => !usable(s)) : [], list };
}

/**
 * The source cards: squares of one size, whatever the width of the dialog; a wider dialog fits more
 * of them in a row instead of making them bigger. Three fit in the narrow dialog.
 */
const sourceGrid = 'grid grid-cols-[repeat(auto-fill,9rem)] gap-3';

const hintOf = (s: SourceInfo, t: (k: MsgKey) => string) => t(!s.enabled ? 'sources.card_disabled' : !s.configured ? 'sources.card_not_configured' : cards[s.id].hint);

/** Under the greyed-out sources, only an admin sees them: where to turn them on or set them up. */
function ManageSources({ show }: { show: boolean }) {
  const { t } = useI18n();
  if (!show) return null;
  return (
    <Link to="/settings?tab=sources" className="inline-block text-[13px] font-semibold text-accent">
      {t('sources.manage_in_settings')} →
    </Link>
  );
}

/**
 * Choosing a source scrolls its step up to the separator under the cards. A step that is still
 * loading may be too short to get there, so it follows the step as it grows, for a moment and until
 * you scroll yourself. No room is kept below: a short step ends with the dialog, with no gap.
 */
function useStepOnChoose(source: string | null) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (source ? followStep(ref.current) : undefined), [source]);
  return ref;
}

/**
 * The name of a new hand-picked collection, typed right where you are (not in a dialog on top):
 * the same field as the other collection forms, what it will hold, and the button below.
 */
function NameForm({ suggested, count, busy, onSubmit, onCancel, autoFocus = true }: { suggested: string; count: number; busy: boolean; onSubmit: (name: string) => void; onCancel?: () => void; autoFocus?: boolean }) {
  const { t, tn } = useI18n();
  const [name, setName] = useState(suggested);
  useEffect(() => setName(suggested), [suggested]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSubmit(name.trim());
      }}
      className="space-y-2"
    >
      <Field label={t('common.name')}>
        <input className={inputClass} autoFocus={autoFocus} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('library.name_placeholder')} />
      </Field>
      <p className="text-xs text-muted">{count ? tn('sources.will_contain', count) : t('sources.empty_collection_hint')}</p>
      <div className="flex gap-2 pt-1">
        <Button type="submit" variant="primary" className="flex-1" disabled={!name.trim()} loading={busy}>
          {t('common.create')}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
    </form>
  );
}

/** Make a hand-picked collection of pictures from a source: create it, then bring the pictures in. */
function useCreateHandpicked() {
  return useAction(
    async ({ name, source, ids }: { name: string; source: string; ids: string[] }) => {
      const c = await api.post<Collection>('/api/collections', { name, type: 'manual' });
      if (ids.length) await api.post(`/api/sources/${source}/import`, { ids, collectionId: c.id });
      return c;
    },
    { invalidate: [['collections'], ['images']] },
  );
}

/**
 * New collection: first where its pictures come from, then that source's own step. Uploads and
 * Immich photos you pick make a hand-picked collection; an Immich album, person, favourites,
 * memories or search can instead make a synced one; AI makes a collection of generated pictures.
 */
export function NewCollectionDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: Collection) => void }) {
  const { t, tn } = useI18n();
  const toast = useToast();
  const offered = useOffered(false);
  const [source, setSource] = useState<string | 'empty' | null>(null);
  const [pending, setPending] = useState<{ ids: string[]; name: string } | null>(null);
  const create = useCreateHandpicked();
  const stepRef = useStepOnChoose(source && source !== 'empty' ? source : null);
  useEffect(() => {
    if (open) {
      setSource(null);
      setPending(null);
    }
  }, [open]);

  const done = (c: Collection) => {
    onCreated(c);
    onClose();
  };
  const picking: Picking = {
    onPick: (ids, name) => setPending({ ids, name }),
    pickLabel: (n) => tn('sources.create_with', n),
    onSynced: done,
  };
  const make = (name: string, ids: string[]) =>
    create.mutate(
      { name, source: info?.id ?? 'uploads', ids },
      {
        onSuccess: (c) => {
          toast(t('library.created'), 'ok');
          done(c);
        },
      },
    );
  const info = offered.list.find((s) => s.id === source);
  const sourceCard = (s: SourceInfo) => (
    <OptionCard
      key={s.id}
      selected={source === s.id}
      onSelect={() => {
        setSource(s.id);
        setPending(null);
      }}
      icon={cards[s.id].icon}
      title={sourceName(s.id, t)}
      hint={hintOf(s, t)}
      square
      disabled={!usable(s)}
    />
  );

  return (
    // As narrow as Add a Canvas while choosing; wide for a source whose step is a grid of photos or a form beside a picture.
    <Modal open={open} onClose={onClose} title={t('library.new')} wide={!!info && (cards[info.id].browse || !!cards[info.id].wide)}>
      {offered.loading ? (
        <Spinner />
      ) : (
        <div className="space-y-6">
          <div className="space-y-3">
            <p className="text-[13px] font-semibold text-ink-2">{t('sources.choose')}</p>
            <div className={sourceGrid} role="radiogroup" aria-label={t('sources.choose')}>
              {offered.ready.map(sourceCard)}
              <OptionCard
                selected={source === 'empty'}
                onSelect={() => {
                  setSource('empty');
                  setPending(null);
                }}
                icon={<FolderPlus className="size-6" />}
                title={t('sources.card_empty')}
                hint={t('sources.card_empty_hint')}
                square
              />
              {offered.unavailable.map(sourceCard)}
            </div>
            <ManageSources show={offered.unavailable.length > 0} />
          </div>
          {source === 'empty' && (
            <div data-source-step className="border-t border-line pt-6">
              <NameForm suggested="" count={0} busy={create.isPending} onSubmit={(name) => make(name, [])} />
            </div>
          )}
          {info && (
            <div ref={stepRef} data-source-step className="border-t border-line pt-6">
              {info.id === 'uploads' && <UploadsSource picking={picking} />}
              {info.id === 'immich' && <ImmichSource picking={picking} />}
              {info.id === 'weather' && <WeatherReportForm onSaved={done} />}
              {info.id === 'ai' && <AiCollectionForm onSaved={done} />}
              {info.id === 'apod' && <ApodCollectionForm onSaved={done} />}
              {info.id === 'commons' && <CommonsCollectionForm onSaved={done} />}
              {info.id === 'unsplash' && <UnsplashCollectionForm onSaved={done} />}
              {info.id === 'gphotos' && <GooglePhotosCollectionForm onSaved={done} />}
            </div>
          )}
          {/* The photos are chosen: name the collection at the bottom of this same window. */}
          {pending && info && (
            <div className="sticky bottom-0 z-30 -mx-6 -mb-6 border-t border-line bg-surface px-6 pt-4 pb-6 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.25)]">
              <NameForm key={pending.ids.join(',')} suggested={pending.name} count={pending.ids.length} busy={create.isPending} onSubmit={(name) => make(name, pending.ids)} onCancel={() => setPending(null)} />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/**
 * Your other collections as a place to pick pictures from, any kind (AI, synced, hand-picked): open
 * one, select pictures, add them. The way back of "Add to collection…" in a collection.
 */
function CollectionsSource({ exclude, picking }: { exclude: number; picking: Picking }) {
  const { t, tn } = useI18n();
  const collections = useCollections();
  const [open, setOpen] = useState<Collection | null>(null);
  const [selected, setSelected] = useState(new Set<number>());
  const images = useQuery({
    queryKey: ['images', open?.id],
    enabled: !!open,
    queryFn: () => api.get<{ items: Image[] }>(`/api/images?collectionId=${open!.id}&limit=500`),
  });
  const others = collections.data?.filter((c) => c.id !== exclude) ?? [];
  const ref = useStayInStep(open?.id);
  if (collections.isLoading) return <Spinner />;
  if (!open)
    return others.length ? (
      <div ref={ref}>
        <CollectionGrid
          items={others}
          onOpen={(id) => {
            setSelected(new Set());
            setOpen(others.find((c) => c.id === id) ?? null);
          }}
        />
      </div>
    ) : (
      <Empty icon={<Images className="size-6" />} title={t('sources.no_other_collections')} />
    );
  const items = images.data?.items ?? [];
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div ref={ref}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button onClick={() => setOpen(null)} className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
          <ArrowLeft className="size-4 shrink-0" /> <span className="truncate">{open.name}</span>
        </button>
        {selected.size === 0 && items.length > 1 && (
          <Button size="sm" variant="ghost" icon={<CheckCheck className="size-4" />} onClick={() => setSelected(new Set(items.map((i) => i.id)))}>
            {t('immich.select_all', { n: items.length })}
          </Button>
        )}
      </div>
      {selected.size > 0 && (
        <div className="sticky top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-3xl bg-ink px-5 py-2.5 text-paper shadow-lift sm:rounded-full">
          <span className="text-sm font-semibold">{tn('common.selected', selected.size)}</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<FolderPlus className="size-3.5" />} loading={picking.busy} onClick={() => picking.onPick([...selected].map(String), open.name)}>
              {picking.pickLabel(selected.size)}
            </Button>
            <Button size="sm" variant="ghost" className="text-paper" onClick={() => setSelected(new Set())}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      )}
      {images.isLoading ? (
        <Spinner />
      ) : items.length ? (
        <PhotoGrid items={items.map((i) => ({ key: i.id, src: thumbUrl(i.id), label: i.originalName ?? '' }))} selected={selected} onToggle={toggle} onOpen={toggle} />
      ) : (
        <Empty icon={<Images className="size-6" />} title={t('library.empty_collection')} />
      )}
    </div>
  );
}

/** Add pictures from a source to a hand-picked collection, right where you are. */
export function AddPhotosDialog({ open, onClose, collection }: { open: boolean; onClose: () => void; collection: Collection }) {
  const { t, tn } = useI18n();
  const toast = useToast();
  const offered = useOffered(true);
  const [source, setSource] = useState<string | null>(null);
  const stepRef = useStepOnChoose(source);
  useEffect(() => {
    if (open) setSource(null);
  }, [open]);
  // Pictures of another collection are already on the hub: they are only added. A source imports them first.
  const add = useAction(
    ({ ids, from }: { ids: string[]; from: string }) =>
      from === 'collections'
        ? api.post(`/api/collections/${collection.id}/items`, { imageIds: ids.map(Number) })
        : api.post(`/api/sources/${from}/import`, { ids, collectionId: collection.id }),
    {
    invalidate: [['collections'], ['images']],
    },
  );
  const picking: Picking = {
    onPick: (ids) =>
      add.mutate(
        { ids, from: source! },
        {
          onSuccess: () => {
            toast(t('sources.added_to', { name: collection.name }), 'ok');
            onClose();
          },
        },
      ),
    pickLabel: (n) => tn('sources.add_n', n),
    busy: add.isPending,
  };
  const sourceCard = (s: SourceInfo) => (
    <OptionCard
      key={s.id}
      selected={source === s.id}
      onSelect={() => setSource(s.id)}
      icon={cards[s.id].icon}
      title={sourceName(s.id, t)}
      hint={hintOf(s, t)}
      square
      disabled={!usable(s)}
    />
  );
  return (
    // Like New collection: narrow while choosing, wide once a source shows its photos.
    <Modal open={open} onClose={onClose} title={t('sources.add_to_named', { name: collection.name })} wide={!!source}>
      <div className="space-y-6">
        <div className="space-y-3">
          <p className="text-[13px] font-semibold text-ink-2">{t('sources.choose')}</p>
          <div className={sourceGrid} role="radiogroup" aria-label={t('sources.choose')}>
            {offered.ready.map(sourceCard)}
            <OptionCard
              selected={source === 'collections'}
              onSelect={() => setSource('collections')}
              icon={<Images className="size-6" />}
              title={t('nav.collections')}
              hint={t('sources.card_collections')}
              square
            />
            {offered.unavailable.map(sourceCard)}
          </div>
          <ManageSources show={offered.unavailable.length > 0} />
        </div>
        {source && (
          <div ref={stepRef} data-source-step className="border-t border-line pt-6">
            {source === 'uploads' && <UploadsSource picking={picking} />}
            {source === 'immich' && <ImmichSource picking={picking} />}
            {source === 'collections' && <CollectionsSource exclude={collection.id} picking={picking} />}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Add pictures of one collection (of any kind) to a hand-picked one, or to a new one. */
export function CopyToCollectionDialog({ open, onClose, from, imageIds, onDone }: { open: boolean; onClose: () => void; from: Collection; imageIds: number[]; onDone: () => void }) {
  const { t, tn } = useI18n();
  const toast = useToast();
  const collections = useCollections();
  const [naming, setNaming] = useState(false);
  useEffect(() => {
    if (open) setNaming(false);
  }, [open]);
  const targets = collections.data?.filter((c) => c.type === 'manual' && c.id !== from.id) ?? [];
  const finish = (name: string) => {
    toast(t('sources.added_to', { name }), 'ok');
    setNaming(false);
    onDone();
    onClose();
  };
  const addTo = useAction((c: Collection) => api.post(`/api/collections/${c.id}/items`, { imageIds }), { invalidate: [['collections'], ['images']] });
  const createWith = useAction((name: string) => api.post<Collection>('/api/collections', { name, type: 'manual', imageIds }), { invalidate: [['collections'], ['images']] });
  return (
    <Modal open={open} onClose={onClose} title={tn('sources.copy_title', imageIds.length)} wide="sm">
      <p className="mb-3 text-sm text-muted">{t('sources.copy_hint')}</p>
      <div className="space-y-2">
        {targets.map((c) => (
          <button
            key={c.id}
            disabled={addTo.isPending}
            className="flex w-full items-center justify-between rounded-2xl bg-surface-2 px-4 py-3 text-left font-semibold hover:bg-line/50 disabled:opacity-60"
            onClick={() => addTo.mutate(c, { onSuccess: () => finish(c.name) })}
          >
            <span className="truncate">{c.name}</span>
            <span className="shrink-0 text-sm font-normal text-muted">{tn('common.photos', c.itemCount)}</span>
          </button>
        ))}
        {naming ? (
          <div className="rounded-2xl border-2 border-dashed border-line p-4">
            <NameForm suggested="" count={imageIds.length} busy={createWith.isPending} onSubmit={(name) => createWith.mutate(name, { onSuccess: () => finish(name) })} onCancel={() => setNaming(false)} />
          </div>
        ) : (
          <button
            className="flex w-full items-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-3 text-left font-semibold hover:bg-surface-2"
            onClick={() => setNaming(true)}
          >
            <FolderPlus className="size-4" /> {t('sources.copy_new')}
          </button>
        )}
      </div>
    </Modal>
  );
}
