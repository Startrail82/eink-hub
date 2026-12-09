import { useEffect, useState } from 'react';
import { api, type ApodCollectionConfig, type Collection } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useI18n } from '../i18n';
import { Button, Field, Modal, Segmented, Toggle, inputClass } from './ui';

const DEFAULT_KEEP = 7;
const MAX_KEEP = 60;

function configOf(c?: Collection): ApodCollectionConfig {
  const raw = (c?.config ?? {}) as Partial<ApodCollectionConfig>;
  return {
    mode: raw.mode === 'random' ? 'random' : 'today',
    keep: Number.isInteger(raw.keep) ? Math.min(MAX_KEEP, Math.max(1, raw.keep!)) : DEFAULT_KEEP,
    randomOnVideo: raw.randomOnVideo === true,
  };
}

/** Change the settings of a picture-of-the-day collection, in a dialog. */
export function ApodCollectionDialog({ open, onClose, collection }: { open: boolean; onClose: () => void; collection: Collection }) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t('apod.collection_edit')}>
      <ApodCollectionForm active={open} collection={collection} onSaved={onClose} />
    </Modal>
  );
}

/**
 * The settings of a NASA picture-of-the-day collection: today's picture or random days, and how many
 * to keep. A new collection when `collection` is not given. `active` restarts the form.
 */
export function ApodCollectionForm({ active = true, collection, onSaved }: { active?: boolean; collection?: Collection; onSaved: (c: Collection) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [mode, setMode] = useState<ApodCollectionConfig['mode']>('today');
  const [keep, setKeep] = useState(String(DEFAULT_KEEP));
  const [randomOnVideo, setRandomOnVideo] = useState(false);

  // Seeded when the dialog opens (or another collection is shown), not on every refetch of the list.
  useEffect(() => {
    if (!active) return;
    const c = configOf(collection);
    setName(collection?.name ?? t('apod.default_name'));
    setMode(c.mode);
    setKeep(String(c.keep));
    setRandomOnVideo(c.randomOnVideo);
  }, [active, collection?.id]);

  const keepN = Math.floor(Number(keep));
  const config = (): ApodCollectionConfig => ({ mode, keep: keepN, randomOnVideo });
  const save = useAction(
    () =>
      collection
        ? api.patch<Collection>(`/api/collections/${collection.id}`, { name: name.trim(), config: config() })
        : api.post<Collection>('/api/collections', { name: name.trim(), type: 'apod', config: config() }),
    { success: t(collection ? 'apod.saved' : 'library.created'), invalidate: [['collections']] },
  );
  const complete = !!name.trim() && keepN >= 1 && keepN <= MAX_KEEP;

  return (
    <>
      <div className="space-y-4">
        <Field label={t('common.name')}>
          <input className={inputClass} autoFocus={!collection} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('library.name_placeholder')} />
        </Field>
        <Field label={t('apod.mode')} hint={t(mode === 'today' ? 'apod.mode_today_hint' : 'apod.mode_random_hint')} group>
          <Segmented
            fill
            value={mode}
            onChange={setMode}
            options={[
              { value: 'today', label: t('apod.mode_today') },
              { value: 'random', label: t('apod.mode_random') },
            ]}
          />
          {mode === 'today' && (
            <div className="mt-3">
              <Toggle label={t('apod.random_on_video')} hint={t('apod.random_on_video_hint')} checked={randomOnVideo} onChange={setRandomOnVideo} />
            </div>
          )}
        </Field>
        <Field label={t('apod.keep')} hint={t('apod.keep_hint')} hintFirst>
          <input className={inputClass} type="number" min={1} max={MAX_KEEP} step={1} value={keep} onChange={(e) => setKeep(e.target.value)} />
        </Field>
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{t('apod.plate_hint')}</p>
      </div>
      <Button variant="primary" className="mt-5 w-full" disabled={!complete} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onSaved })}>
        {collection ? t('common.save') : t('common.create')}
      </Button>
    </>
  );
}
