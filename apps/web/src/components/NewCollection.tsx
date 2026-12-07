import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FolderPlus, Flower, ImagePlus, Plug, Sparkles } from 'lucide-react';
import { api, type Collection, type SourceInfo } from '../lib/api';
import { useI18n, type MsgKey } from '../i18n';
import { useAction, useCollections, useSources } from '../lib/hooks';
import { useIsAdmin } from '../lib/me';
import { AiCollectionForm } from './AiCollection';
import { ImmichSource, type Picking } from '../pages/Immich';
import { UploadsSource } from '../pages/Uploads';
import { Button, Empty, Field, Modal, OptionCard, Spinner, inputClass, useToast } from './ui';

/**
 * The sources this web app has a form for, in the order they are offered. A source the server adds
 * also needs its entry here (and its form below) to be offered.
 */
const cards: Record<string, { icon: ReactNode; title: MsgKey | null; name?: string; hint: MsgKey; browse: boolean }> = {
  uploads: { icon: <ImagePlus className="size-6" />, title: 'sources.name.uploads', hint: 'sources.card_uploads', browse: true },
  immich: { icon: <Flower className="size-6" />, title: null, name: 'Immich', hint: 'sources.card_immich', browse: true },
  ai: { icon: <Sparkles className="size-6" />, title: 'library.ai', hint: 'sources.card_ai', browse: false },
};

/** The sources to offer: those the server has and this app knows, set up or not (one not set up says how). */
function useOffered(browseOnly: boolean) {
  const sources = useSources();
  const list = (sources.data ?? []).filter((s) => cards[s.id] && (!browseOnly || cards[s.id].browse));
  return { loading: sources.isLoading, list };
}

/** Uploads turned off in Settings is not "not set up": it is off, and cannot be chosen. */
const isOff = (s: SourceInfo) => s.id === 'uploads' && !s.configured;
const hintOf = (s: SourceInfo, t: (k: MsgKey) => string) => t(isOff(s) ? 'sources.card_disabled' : s.configured ? cards[s.id].hint : 'sources.card_not_configured');

/** A source that is not set up: an admin is sent to Settings, anyone else is told to ask one. */
function NotConfigured({ name }: { name: string }) {
  const { t } = useI18n();
  const admin = useIsAdmin();
  return (
    <Empty icon={<Plug className="size-6" />} title={t('sources.not_configured_title', { name })}>
      {admin ? (
        <Link to="/settings?tab=sources" className="mt-2 inline-block font-semibold text-accent">
          {t('sources.configure_in_settings')} →
        </Link>
      ) : (
        <p>{t('sources.ask_admin')}</p>
      )}
    </Empty>
  );
}

/** Ask for a collection's name, with a suggestion. */
function NamePrompt({ open, suggested, count, busy, onClose, onSubmit }: { open: boolean; suggested: string; count: number; busy: boolean; onClose: () => void; onSubmit: (name: string) => void }) {
  const { t, tn } = useI18n();
  const [name, setName] = useState(suggested);
  useEffect(() => {
    if (open) setName(suggested);
  }, [open, suggested]);
  return (
    <Modal open={open} onClose={onClose} title={t('library.new')} wide="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSubmit(name.trim());
        }}
      >
        <Field label={t('common.name')} hint={count ? tn('sources.will_contain', count) : t('sources.empty_collection_hint')}>
          <input className={inputClass} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('library.name_placeholder')} />
        </Field>
        <Button type="submit" variant="primary" className="mt-4 w-full" disabled={!name.trim()} loading={busy}>
          {t('common.create')}
        </Button>
      </form>
    </Modal>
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
  const info = offered.list.find((s) => s.id === source);
  const nameOf = (id: string) => (cards[id].title ? t(cards[id].title!) : cards[id].name!);

  return (
    <Modal open={open} onClose={onClose} title={t('library.new')} wide>
      {offered.loading ? (
        <Spinner />
      ) : (
        <div className="space-y-6">
          <div className="space-y-3">
            <p className="text-[13px] font-semibold text-ink-2">{t('sources.choose')}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label={t('sources.choose')}>
              {offered.list.map((s) => (
                <OptionCard
                  key={s.id}
                  selected={source === s.id}
                  onSelect={() => setSource(s.id)}
                  icon={cards[s.id].icon}
                  title={nameOf(s.id)}
                  hint={hintOf(s, t)}
                  muted={!s.configured}
                  disabled={isOff(s)}
                />
              ))}
              <OptionCard
                selected={source === 'empty'}
                onSelect={() => {
                  setSource('empty');
                  setPending({ ids: [], name: '' });
                }}
                icon={<FolderPlus className="size-6" />}
                title={t('sources.card_empty')}
                hint={t('sources.card_empty_hint')}
              />
            </div>
          </div>
          {info && (
            <div className="border-t border-line pt-6">
              {info.id === 'uploads' && <UploadsSource picking={picking} />}
              {info.id === 'immich' && <ImmichSource picking={picking} />}
              {info.id === 'ai' && (info.configured ? <AiCollectionForm onSaved={done} /> : <NotConfigured name={nameOf('ai')} />)}
            </div>
          )}
        </div>
      )}
      <NamePrompt
        open={!!pending}
        suggested={pending?.name ?? ''}
        count={pending?.ids.length ?? 0}
        busy={create.isPending}
        onClose={() => {
          setPending(null);
          if (source === 'empty') setSource(null);
        }}
        onSubmit={(name) =>
          create.mutate(
            { name, source: source === 'empty' || !source ? 'uploads' : source, ids: pending?.ids ?? [] },
            {
              onSuccess: (c) => {
                toast(t('library.created'), 'ok');
                setPending(null);
                done(c);
              },
            },
          )
        }
      />
    </Modal>
  );
}

/** Add pictures from a source to a hand-picked collection, right where you are. */
export function AddPhotosDialog({ open, onClose, collection }: { open: boolean; onClose: () => void; collection: Collection }) {
  const { t, tn } = useI18n();
  const toast = useToast();
  const offered = useOffered(true);
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (open) setSource(null);
  }, [open]);
  const add = useAction(({ ids, from }: { ids: string[]; from: string }) => api.post(`/api/sources/${from}/import`, { ids, collectionId: collection.id }), {
    invalidate: [['collections'], ['images']],
  });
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
  return (
    <Modal open={open} onClose={onClose} title={t('sources.add_to_named', { name: collection.name })} wide>
      <div className="space-y-6">
        <div className="space-y-3">
          <p className="text-[13px] font-semibold text-ink-2">{t('sources.choose')}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label={t('sources.choose')}>
            {offered.list.map((s) => (
              <OptionCard
                key={s.id}
                selected={source === s.id}
                onSelect={() => setSource(s.id)}
                icon={cards[s.id].icon}
                title={cards[s.id].title ? t(cards[s.id].title!) : cards[s.id].name!}
                hint={hintOf(s, t)}
                muted={!s.configured}
                disabled={isOff(s)}
              />
            ))}
          </div>
        </div>
        {source && (
          <div className="border-t border-line pt-6">
            {source === 'uploads' && <UploadsSource picking={picking} />}
            {source === 'immich' && <ImmichSource picking={picking} />}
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
        <button
          className="flex w-full items-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-3 text-left font-semibold hover:bg-surface-2"
          onClick={() => setNaming(true)}
        >
          <FolderPlus className="size-4" /> {t('sources.copy_new')}
        </button>
      </div>
      <NamePrompt
        open={naming}
        suggested=""
        count={imageIds.length}
        busy={createWith.isPending}
        onClose={() => setNaming(false)}
        onSubmit={(name) => createWith.mutate(name, { onSuccess: () => finish(name) })}
      />
    </Modal>
  );
}
