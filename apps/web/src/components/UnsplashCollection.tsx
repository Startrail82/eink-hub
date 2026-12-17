import { useEffect, useState } from 'react';
import { api, type Collection, type UnsplashCollectionConfig } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useI18n, type MsgKey } from '../i18n';
import { Button, Field, Modal, Segmented, inputClass } from './ui';

const DEFAULT_BATCH = 10;
const DEFAULT_KEEP = 30;
const MAX_BATCH = 30;
const modes = ['topic', 'collection', 'search'] as const;
const orientations = ['any', 'landscape', 'portrait'] as const;

function configOf(c?: Collection): UnsplashCollectionConfig {
  const raw = (c?.config ?? {}) as Partial<UnsplashCollectionConfig>;
  const int = (v: unknown, min: number, max: number, d: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : d);
  return {
    mode: modes.includes(raw.mode as UnsplashCollectionConfig['mode']) ? raw.mode! : 'topic',
    value: typeof raw.value === 'string' ? raw.value : '',
    orientation: orientations.includes(raw.orientation as UnsplashCollectionConfig['orientation']) ? raw.orientation! : 'any',
    batch: int(raw.batch, 1, MAX_BATCH, DEFAULT_BATCH),
    keep: int(raw.keep, 0, Infinity, DEFAULT_KEEP),
  };
}

/** The mode a pasted address says (a topic's or a collection's), as the server reads it (lib/unsplash/client.ts refOf). */
function modeOfAddress(v: string): UnsplashCollectionConfig['mode'] | null {
  const m = /unsplash\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(t|topics|collections)\//i.exec(v);
  return m ? (m[1].toLowerCase() === 'collections' ? 'collection' : 'topic') : null;
}

const valueLabel: Record<UnsplashCollectionConfig['mode'], MsgKey> = { topic: 'unsplash.topic', collection: 'unsplash.collection', search: 'unsplash.search' };
const valueHint: Record<UnsplashCollectionConfig['mode'], MsgKey> = { topic: 'unsplash.topic_hint', collection: 'unsplash.collection_hint', search: 'unsplash.search_hint' };
const valuePlaceholder: Record<UnsplashCollectionConfig['mode'], string> = { topic: 'nature', collection: 'https://unsplash.com/collections/…', search: 'misty forest' };

/** Change the settings of an Unsplash collection, in a dialog. */
export function UnsplashCollectionDialog({ open, onClose, collection }: { open: boolean; onClose: () => void; collection: Collection }) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t('unsplash.collection_edit')}>
      <UnsplashCollectionForm active={open} collection={collection} onSaved={onClose} />
    </Modal>
  );
}

/**
 * The settings of an Unsplash collection: a topic, an Unsplash collection or search words, the
 * orientation, and how many photos come each day and are kept. A new collection when `collection`
 * is not given. `active` restarts the form.
 */
export function UnsplashCollectionForm({ active = true, collection, onSaved }: { active?: boolean; collection?: Collection; onSaved: (c: Collection) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [mode, setMode] = useState<UnsplashCollectionConfig['mode']>('topic');
  const [value, setValue] = useState('');
  const [orientation, setOrientation] = useState<UnsplashCollectionConfig['orientation']>('any');
  const [batch, setBatch] = useState(String(DEFAULT_BATCH));
  const [keep, setKeep] = useState(String(DEFAULT_KEEP));

  // Seeded when the dialog opens (or another collection is shown), not on every refetch of the list.
  useEffect(() => {
    if (!active) return;
    const c = configOf(collection);
    setName(collection?.name ?? t('unsplash.default_name'));
    setMode(c.mode);
    setValue(c.value);
    setOrientation(c.orientation);
    setBatch(String(c.batch));
    setKeep(String(c.keep));
  }, [active, collection?.id]);

  const batchN = Math.floor(Number(batch));
  const keepN = Math.floor(Number(keep));
  const config = (): UnsplashCollectionConfig => ({ mode, value: value.trim(), orientation, batch: batchN, keep: keepN });
  const save = useAction(
    () =>
      collection
        ? api.patch<Collection>(`/api/collections/${collection.id}`, { name: name.trim(), config: config() })
        : api.post<Collection>('/api/collections', { name: name.trim(), type: 'unsplash', config: config() }),
    { success: t(collection ? 'apod.saved' : 'library.created'), invalidate: [['collections']] },
  );
  const complete =
    !!name.trim() && (mode === 'search' || !!value.trim()) && batchN >= 1 && batchN <= MAX_BATCH && keep.trim() !== '' && keepN >= 0;

  return (
    <>
      <div className="space-y-4">
        <Field label={t('common.name')}>
          <input className={inputClass} autoFocus={!collection} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('library.name_placeholder')} />
        </Field>
        <Field label={t('unsplash.mode')} group>
          <Segmented
            fill
            value={mode}
            onChange={setMode}
            options={modes.map((m) => ({ value: m, label: t(`unsplash.mode_${m}`) }))}
          />
        </Field>
        <Field label={t(valueLabel[mode])} hint={t(valueHint[mode])}>
          <input
            className={inputClass}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              // A pasted address says what it is: a topic's address in collection mode would name no collection.
              const said = modeOfAddress(e.target.value);
              if (said) setMode(said);
            }}
            placeholder={valuePlaceholder[mode]}
          />
        </Field>
        <Field label={t('unsplash.orientation')} group>
          <Segmented
            fill
            value={orientation}
            onChange={setOrientation}
            options={[
              { value: 'any', label: t('unsplash.orientation_any') },
              { value: 'landscape', label: t('canvasSettings.landscape') },
              { value: 'portrait', label: t('canvasSettings.portrait') },
            ]}
          />
        </Field>
        <Field label={t('unsplash.batch')} hint={t('unsplash.batch_hint')} hintFirst>
          <input className={inputClass} type="number" min={1} max={MAX_BATCH} step={1} value={batch} onChange={(e) => setBatch(e.target.value)} />
        </Field>
        <Field label={t('common.keep')} hint={t('common.keep_hint')} hintFirst>
          <input className={inputClass} type="number" min={0} step={1} value={keep} onChange={(e) => setKeep(e.target.value)} />
        </Field>
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{t('unsplash.plate_hint')}</p>
      </div>
      <Button variant="primary" className="mt-5 w-full" disabled={!complete} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onSaved })}>
        {collection ? t('common.save') : t('common.create')}
      </Button>
    </>
  );
}
