import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FolderPlus } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCollections } from '../lib/hooks';
import { Button, SectionTitle, Spinner } from '../components/ui';
import { CollectionsList, CollectionView } from './Library';

/**
 * Collections: what a Canvas shows, hand-picked (single pictures from any source) or automatic (one
 * source with its settings). "New collection" starts from where the pictures come from. The open
 * collection lives in the URL (`?album=`), so other pages can link straight to it.
 */
export function Collections() {
  const { t } = useI18n();
  const collections = useCollections();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const openId = Number(params.get('album')) || null;
  const open = collections.data?.find((c) => c.id === openId);

  if (collections.isLoading) return <Spinner />;
  if (open) return <CollectionView collection={open} onBack={() => setParams({})} backLabel={t('nav.collections')} />;

  return (
    <>
      <SectionTitle
        title={t('nav.collections')}
        subtitle={t('collections.subtitle')}
        action={
          <Button variant="primary" icon={<FolderPlus className="size-4" />} onClick={() => setCreating(true)}>
            {t('library.new')}
          </Button>
        }
      />
      <CollectionsList onOpen={(id) => setParams({ album: String(id) })} creating={creating} setCreating={setCreating} />
    </>
  );
}
