import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CloudSun, Flower, ImagePlus, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCollections, useImmichStatus, useSettings } from '../lib/hooks';
import { AiCollectionDialog } from '../components/AiCollection';
import { Button, Empty, Segmented, Spinner } from '../components/ui';
import { CollectionGrid, NewCollectionDialog } from './Library';
import { UploadsSource } from './Uploads';
import { ImmichSource } from './Immich';

export type SourceId = 'uploads' | 'immich' | 'ai' | 'weather';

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

/** Which source a collection type belongs to; none for a hand-picked collection. */
export const sourceOfType = (type: string): SourceId | undefined => (type.startsWith('immich_') ? 'immich' : type === 'ai' ? 'ai' : type === 'weather' ? 'weather' : undefined);

/**
 * The sources: where pictures come from. Each is a tab. A source lets you pick single pictures
 * for a hand-picked collection (Uploads, Immich), fill an automatic collection by itself
 * (Immich, AI), or both; a new kind of source (a calendar, an RSS photo feed, Home Assistant...)
 * is one more entry in `sources` below.
 */
export function SourcesTab({ onOpen }: { onOpen: (id: number, source: SourceId) => void }) {
  const { t } = useI18n();
  const collections = useCollections();
  const immich = useImmichStatus();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const requested = params.get('source');

  const sources: { id: SourceId; label: ReactNode; render: () => ReactNode }[] = [
    {
      id: 'uploads',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <ImagePlus className="size-3.5" />
          {t('sources.name.uploads')}
        </span>
      ),
      render: () => <UploadsSource />,
    },
    {
      id: 'immich',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <Flower className="size-3.5" />
          Immich
        </span>
      ),
      render: () => (
        <>
          <SyncedCollections match={(c) => sourceOfType(c.type) === 'immich'} onOpen={(id) => onOpen(id, 'immich')} />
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
      render: () => <AiSource onOpen={(id) => onOpen(id, 'ai')} />,
    },
    {
      id: 'weather',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <CloudSun className="size-3.5" />
          {t('collectionType.weather')}
        </span>
      ),
      render: () => <WeatherSource onOpen={(id) => onOpen(id, 'weather')} />,
    },
  ];

  if (collections.isLoading || immich.isLoading || settings.isLoading) return <Spinner />;

  const active = sources.find((s) => s.id === requested) ?? sources[0];
  // The tab changes, the collection being picked for (?target) stays.
  const choose = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('source', id);
    setParams(next);
  };

  return (
    <>
      <p className="mb-4 text-[13px] text-muted">{t('sources.subtitle')}</p>
      <Segmented value={active.id} onChange={choose} options={sources.map((s) => ({ value: s.id, label: s.label }))} className="mb-6 max-w-full overflow-x-auto scrollbar-none" />
      {active.render()}
    </>
  );
}
