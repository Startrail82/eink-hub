import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CloudSun, Flower, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCollections, useImmichStatus, useSettings } from '../lib/hooks';
import { AiCollectionDialog } from '../components/AiCollection';
import { Button, Empty, SectionTitle, Segmented, Spinner } from '../components/ui';
import { CollectionGrid, CollectionView, NewCollectionDialog } from './Library';
import { ImmichSource } from './Immich';

type SourceId = 'immich' | 'ai' | 'weather';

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

function WeatherSource({ onOpen }: { onOpen: (id: number) => void }) {
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const reports = useCollections().data?.filter((c) => c.type === 'weather') ?? [];
  return (
    <>
      <div className="mb-6 flex justify-end">
        <Button variant="primary" icon={<CloudSun className="size-4" />} onClick={() => setCreating(true)}>
          {t('weather.report_new')}
        </Button>
      </div>
      {reports.length ? (
        <CollectionGrid items={reports} onOpen={onOpen} />
      ) : (
        <Empty icon={<CloudSun className="size-6" />} title={t('collectionType.weather')}>
          {t('weather.report_empty')}
        </Empty>
      )}
      <NewCollectionDialog type="weather" open={creating} onClose={() => setCreating(false)} onCreated={(c) => onOpen(c.id)} />
    </>
  );
}

/**
 * Collections that fill themselves. Each source is a tab; a new kind of source (a calendar,
 * an RSS photo feed, Home Assistant...) is one more entry in `sources` below.
 */
export function Sources() {
  const { t } = useI18n();
  const collections = useCollections();
  const immich = useImmichStatus();
  const settings = useSettings();
  // Both the open album and the tab live in the URL, so other pages can link straight to them.
  const [params, setParams] = useSearchParams();
  const openId = Number(params.get('album')) || null;
  const requested = params.get('source');
  const open = collections.data?.find((c) => c.id === openId);

  const sources: { id: SourceId; label: ReactNode; belongs: (type: string) => boolean; render: () => ReactNode }[] = [
    {
      id: 'immich',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <Flower className="size-3.5" />
          Immich
        </span>
      ),
      belongs: (type) => type.startsWith('immich_'),
      render: () => (
        <>
          <SyncedCollections match={(c) => c.type.startsWith('immich_')} onOpen={(id) => setParams({ source: 'immich', album: String(id) })} />
          <ImmichSource />
        </>
      ),
    },
    {
      id: 'ai',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="size-3.5" />
          {t('library.ai')}
        </span>
      ),
      belongs: (type) => type === 'ai',
      render: () => <AiSource onOpen={(id) => setParams({ source: 'ai', album: String(id) })} />,
    },
    {
      id: 'weather',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <CloudSun className="size-3.5" />
          {t('collectionType.weather')}
        </span>
      ),
      belongs: (type) => type === 'weather',
      render: () => <WeatherSource onOpen={(id) => setParams({ source: 'weather', album: String(id) })} />,
    },
  ];

  if (collections.isLoading || immich.isLoading || settings.isLoading) return <Spinner />;

  // Without a choice in the URL, start on a source that is already connected.
  const fallback: SourceId = immich.data?.configured ? 'immich' : settings.data?.aiConfigured ? 'ai' : 'immich';
  const active = sources.find((s) => s.id === (open ? sources.find((x) => x.belongs(open.type))?.id : requested)) ?? sources.find((s) => s.id === fallback)!;

  if (open) return <CollectionView collection={open} onBack={() => setParams({ source: active.id })} backLabel={t('sources.title')} />;

  return (
    <>
      <SectionTitle title={t('sources.title')} subtitle={t('sources.subtitle')} />
      <Segmented
        value={active.id}
        onChange={(id) => setParams({ source: id })}
        options={sources.map((s) => ({ value: s.id, label: s.label }))}
        className="mb-6 max-w-full overflow-x-auto scrollbar-none"
      />
      {active.render()}
    </>
  );
}
