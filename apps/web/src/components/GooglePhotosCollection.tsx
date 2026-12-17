import { useEffect, useState } from 'react';
import { api, type Collection, type GPhotosCollectionConfig } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useI18n } from '../i18n';
import { Button, Field, Modal, Segmented, inputClass } from './ui';

/** The links Google gives for a shared album (the server checks the same). */
const SHARE_URL = /^https:\/\/(photos\.app\.goo\.gl\/[\w-]+|photos\.google\.com\/(u\/\d+\/)?share\/[\w-]+)/;

/** Change the shared album of a Google Photos collection, in a dialog. */
export function GooglePhotosCollectionDialog({ open, onClose, collection }: { open: boolean; onClose: () => void; collection: Collection }) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t('gphotos.collection_edit')}>
      <GooglePhotosCollectionForm active={open} collection={collection} onSaved={onClose} />
    </Modal>
  );
}

/**
 * The settings of a Google Photos collection: the link of a shared album, whose photos it keeps in step
 * with. A new collection when `collection` is not given. `active` restarts the form.
 */
export function GooglePhotosCollectionForm({ active = true, collection, onSaved }: { active?: boolean; collection?: Collection; onSaved: (c: Collection) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [orientation, setOrientation] = useState<GPhotosCollectionConfig['orientation']>('all');

  // Seeded when the dialog opens (or another collection is shown), not on every refetch of the list.
  useEffect(() => {
    if (!active) return;
    const raw = (collection?.config ?? {}) as Partial<GPhotosCollectionConfig>;
    setName(collection?.name ?? t('gphotos.default_name'));
    setUrl(typeof raw.url === 'string' ? raw.url : '');
    setOrientation(raw.orientation === 'landscape' || raw.orientation === 'portrait' ? raw.orientation : 'all');
  }, [active, collection?.id]);

  const config = (): GPhotosCollectionConfig => ({ url: url.trim(), orientation });
  const save = useAction(
    () =>
      collection
        ? api.patch<Collection>(`/api/collections/${collection.id}`, { name: name.trim(), config: config() })
        : api.post<Collection>('/api/collections', { name: name.trim(), type: 'gphotos', config: config() }),
    { success: t(collection ? 'apod.saved' : 'library.created'), invalidate: [['collections']] },
  );
  const validUrl = SHARE_URL.test(url.trim());
  const complete = !!name.trim() && validUrl;

  return (
    <>
      <div className="space-y-4">
        <Field label={t('common.name')}>
          <input className={inputClass} autoFocus={!collection} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('library.name_placeholder')} />
        </Field>
        <Field label={t('gphotos.url')} hint={t('gphotos.url_hint')}>
          <input
            className={inputClass}
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://photos.app.goo.gl/…"
            aria-invalid={!!url.trim() && !validUrl}
          />
        </Field>
        <Field label={t('unsplash.orientation')} hint={t('gphotos.orientation_hint')} group>
          <Segmented
            fill
            value={orientation}
            onChange={setOrientation}
            options={[
              { value: 'all', label: t('unsplash.orientation_any') },
              { value: 'landscape', label: t('canvasSettings.landscape') },
              { value: 'portrait', label: t('canvasSettings.portrait') },
            ]}
          />
        </Field>
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{t('gphotos.notice')}</p>
      </div>
      <Button variant="primary" className="mt-5 w-full" disabled={!complete} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onSaved })}>
        {collection ? t('common.save') : t('common.create')}
      </Button>
    </>
  );
}
