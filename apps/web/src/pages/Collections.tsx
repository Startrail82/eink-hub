import { useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n';
import { useCollections, useSources } from '../lib/hooks';
import { SectionTitle, Segmented, Spinner } from '../components/ui';
import { CollectionsTab, CollectionView } from './Library';
import { SourcesTab, sourceOfType } from './Sources';

type Tab = 'collections' | 'sources';

/**
 * Collections + Sources. Collections are what a Canvas shows: hand-picked (single pictures from
 * any source) or automatic (one source with its settings). Sources are where pictures come from.
 * The tab, the source, the open collection and the collection being picked for all live in the URL
 * (`?tab=`, `?source=`, `?album=`, `?target=`), so other pages can link straight to them.
 */
export function Collections() {
  const { t } = useI18n();
  const collections = useCollections();
  const sources = useSources();
  const [params, setParams] = useSearchParams();
  const openId = Number(params.get('album')) || null;
  const open = collections.data?.find((c) => c.id === openId);
  const tab: Tab = params.get('tab') === 'sources' ? 'sources' : 'collections';

  if (collections.isLoading || sources.isLoading) return <Spinner />;

  // Back goes where the collection lives: the Collections tab, or the tab of its source.
  if (open) {
    const source = sourceOfType(sources.data, open.type);
    const back = () => setParams(source && tab === 'sources' ? { tab: 'sources', source } : {});
    return <CollectionView collection={open} onBack={back} backLabel={t(source && tab === 'sources' ? 'nav.sources_tab' : 'nav.collections_tab')} />;
  }

  return (
    <>
      <SectionTitle title={t('nav.collections')} subtitle={t('collections.subtitle')} />
      <Segmented
        value={tab}
        onChange={(v) => setParams(v === 'sources' ? { tab: 'sources' } : {})}
        options={[
          { value: 'collections', label: t('nav.collections_tab') },
          { value: 'sources', label: t('nav.sources_tab') },
        ]}
        className="mb-6"
      />
      {tab === 'sources' ? (
        <SourcesTab onOpen={(id, source) => setParams({ tab: 'sources', source, album: String(id) })} />
      ) : (
        <CollectionsTab onOpen={(id) => setParams({ album: String(id) })} />
      )}
    </>
  );
}
