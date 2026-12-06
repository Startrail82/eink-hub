import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Flower, ImagePlus, Plug, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import type { SourceInfo } from '../lib/api';
import { useCollections, useSettings, useSources } from '../lib/hooks';
import { AiCollectionDialog } from '../components/AiCollection';
import { Button, Empty, Segmented, Spinner } from '../components/ui';
import { CollectionGrid } from './Library';
import { UploadsSource } from './Uploads';
import { AssetBrowser, ImmichSource, useSourceItems } from './Immich';

/** What a source tab shows: its own collections first, then whatever it needs to make new ones. */
function SyncedCollections({ match, onOpen }: { match: (c: { type: string }) => boolean; onOpen: (id: number) => void }) {
  const { t } = useI18n();
  const items = useCollections().data?.filter(match) ?? [];
  if (!items.length) return null;
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-muted">{t('sources.synced')}</h2>
      <CollectionGrid items={items} onOpen={onOpen} />
    </section>
  );
}

function AiSource({ onOpen }: { onOpen: (id: number) => void }) {
  const { t } = useI18n();
  const ready = !!useSettings().data?.aiConfigured;
  const [creating, setCreating] = useState(false);
  const generated = useCollections().data?.filter((c) => c.type === 'ai') ?? [];
  return (
    <>
      {ready && (
        <div className="mb-6 flex justify-end">
          <Button variant="primary" icon={<Sparkles className="size-4" />} onClick={() => setCreating(true)}>
            {t('library.new_ai')}
          </Button>
        </div>
      )}
      {generated.length > 0 && <CollectionGrid items={generated} onOpen={onOpen} />}
      {!ready && (
        <Empty icon={<Sparkles className="size-6" />} title={t('library.ai')}>
          <p>{t('ai.setup_needed')}</p>
          <Link to="/settings" className="mt-4 inline-block font-semibold text-accent">
            {t('immich.go_settings')} →
          </Link>
        </Empty>
      )}
      {ready && !generated.length && (
        <Empty icon={<Sparkles className="size-6" />} title={t('library.empty')}>
          {t('library.empty_ai_hint')}
        </Empty>
      )}
      <AiCollectionDialog open={creating} onClose={() => setCreating(false)} onCreated={(c) => onOpen(c.id)} />
    </>
  );
}

/** Which source an automatic collection belongs to, by its type; none for a hand-picked collection. */
export const sourceOfType = (sources: SourceInfo[] | undefined, type: string): string | undefined => sources?.find((s) => s.collectionTypes.includes(type))?.id;

/** A source this version of the web app knows: its own tab, with the dialogs it needs. */
interface KnownSource {
  icon: ReactNode;
  /** The tab's name: a text key, or a proper name that is not translated. A source without either is named by its id. */
  label?: 'sources.name.uploads' | 'library.ai';
  name?: string;
  render: (onOpen: (id: number) => void) => ReactNode;
}

const known: Record<string, KnownSource> = {
  uploads: { icon: <ImagePlus className="size-3.5" />, label: 'sources.name.uploads', render: () => <UploadsSource /> },
  immich: {
    icon: <Flower className="size-3.5" />,
    name: 'Immich',
    render: (onOpen) => (
      <>
        <SyncedCollections match={(c) => c.type.startsWith('immich_')} onOpen={onOpen} />
        <ImmichSource />
      </>
    ),
  },
  ai: { icon: <Sparkles className="size-3.5" />, label: 'library.ai', render: (onOpen) => <AiSource onOpen={onOpen} /> },
};

/** Any other source the server has: its collections, and its pictures to look through if it can browse. */
function GenericSource({ info, onOpen }: { info: SourceInfo; onOpen: (id: number) => void }) {
  const { t } = useI18n();
  const browse = info.capabilities.includes('browse') && info.configured;
  const items = useSourceItems(info.id, browse ? {} : null);
  return (
    <>
      <SyncedCollections match={(c) => info.collectionTypes.includes(c.type)} onOpen={onOpen} />
      {!info.configured && (
        <Empty icon={<Plug className="size-6" />} title={info.id}>
          {t('sources.not_configured')}
        </Empty>
      )}
      {browse && (
        <AssetBrowser
          source={info.id}
          assets={items.data?.pages.flatMap((p) => p.items) ?? []}
          loading={items.isLoading}
          hasMore={items.hasNextPage}
          loadMore={() => items.fetchNextPage()}
        />
      )}
      {info.configured && !browse && <p className="text-sm text-muted">{t('sources.generic_fill_hint')}</p>}
    </>
  );
}

/**
 * The sources: where pictures come from. The tabs are what `GET /api/sources` lists, so a source
 * added on the server shows up here without a change. The ones this app knows (Uploads, Immich, AI)
 * bring their own dialogs; any other gets a generic tab with its collections and, when it can
 * browse, its pictures.
 */
export function SourcesTab({ onOpen }: { onOpen: (id: number, source: string) => void }) {
  const { t } = useI18n();
  const sources = useSources();
  const collections = useCollections();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const requested = params.get('source');

  if (sources.isLoading || collections.isLoading || settings.isLoading) return <Spinner />;
  const list = sources.data ?? [];
  const active = list.find((s) => s.id === requested) ?? list[0];
  if (!active) return null;
  // The tab changes, the collection being picked for (?target) stays.
  const choose = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('source', id);
    setParams(next);
  };
  const open = (id: number) => onOpen(id, active.id);
  const k = known[active.id];

  return (
    <>
      <p className="mb-4 text-[13px] text-muted">{t('sources.subtitle')}</p>
      <Segmented
        value={active.id}
        onChange={choose}
        options={list.map((s) => ({
          value: s.id,
          label: (
            <span className="inline-flex items-center gap-1.5">
              {known[s.id]?.icon ?? <Plug className="size-3.5" />}
              {known[s.id]?.label ? t(known[s.id].label!) : (known[s.id]?.name ?? s.id)}
            </span>
          ),
        }))}
        className="mb-6 max-w-full overflow-x-auto scrollbar-none"
      />
      {k ? k.render(open) : <GenericSource info={active} onOpen={open} />}
    </>
  );
}
