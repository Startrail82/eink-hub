import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FolderPlus, ImagePlus, Send, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../i18n';
import { useAction, useCollections } from '../lib/hooks';
import { PhotoGrid } from '../components/PhotoGrid';
import { useSourceItems } from './Immich';
import { SendDialog } from '../components/SendDialog';
import { TargetBanner, useTarget } from '../components/PickTarget';
import { Button, Empty, Modal, Spinner, useConfirm, useToast } from '../components/ui';

/**
 * The Uploads source: the pictures you put on the hub yourself. It only lets you pick single
 * pictures (for a hand-picked collection); it has no automatic collections.
 */
export function UploadsSource() {
  const { t, tn } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const target = useTarget();
  const collections = useCollections();
  const fileRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(new Set<number>());
  const [sendId, setSendId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  // The pictures come from the generic browse API of the Uploads source, like Immich's.
  const items = useSourceItems('uploads', {});
  const uploads = items.data?.pages.flatMap((p) => p.items) ?? [];
  const invalidate = [['sources', 'uploads'], ['images'], ['collections']];
  const done = () => setSelected(new Set());

  const addTo = useAction((b: { collectionId: number; name: string }) => api.post(`/api/sources/uploads/import`, { ids: [...selected].map(String), collectionId: b.collectionId }), {
    success: undefined,
    invalidate,
  });
  const add = (c: { id: number; name: string }) =>
    addTo.mutate({ collectionId: c.id, name: c.name }, { onSuccess: () => { toast(t('sources.added_to', { name: c.name }), 'ok'); setAddOpen(false); done(); } });
  const remove = useAction(() => Promise.all([...selected].map((id) => api.del(`/api/images/${id}`))), { success: t('sources.deleted'), invalidate });

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const form = new FormData();
      for (const f of Array.from(files)) form.append('files', f, f.name);
      await api.post('/api/images', form);
      toast(tn('library.uploaded', files.length), 'ok');
      qc.invalidateQueries({ queryKey: ['sources', 'uploads'] });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const manual = collections.data?.filter((c) => c.type === 'manual') ?? [];

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
      <TargetBanner />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{t('sources.uploads_hint')}</p>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
        <Button variant="primary" icon={<Upload className="size-4" />} loading={uploading} onClick={() => fileRef.current?.click()}>
          {t('library.upload')}
        </Button>
      </div>
      {selected.size > 0 && (
        <div className="sticky top-16 z-20 mb-4 flex items-center justify-between gap-2 rounded-full bg-ink px-5 py-2.5 text-paper shadow-lift md:top-4">
          <span className="text-sm font-semibold">{tn('common.selected', selected.size)}</span>
          <div className="flex gap-2">
            {selected.size === 1 && (
              <Button size="sm" icon={<Send className="size-3.5" />} onClick={() => setSendId([...selected][0])}>
                {t('device.show')}
              </Button>
            )}
            <Button size="sm" icon={<FolderPlus className="size-3.5" />} onClick={() => (target ? add(target) : setAddOpen(true))}>
              {target ? t('sources.add_to_named', { name: target.name }) : t('immich.add_to_collection')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<Trash2 className="size-3.5" />}
              onClick={async () => (await confirm({ title: t('common.delete'), message: t('sources.confirm_delete') })) && remove.mutate(undefined, { onSuccess: done })}
            >
              {t('common.delete')}
            </Button>
            <Button size="sm" variant="ghost" className="text-paper" onClick={done}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      )}
      {items.isLoading ? (
        <Spinner />
      ) : uploads.length ? (
        <PhotoGrid items={uploads.map((i) => ({ key: Number(i.id), src: i.thumb ?? '', label: i.name ?? '' }))} selected={selected} onToggle={toggle} onOpen={setSendId} />
      ) : (
        <Empty icon={<ImagePlus className="size-6" />} title={t('sources.uploads_empty')}>
          {t('library.empty_manual_hint')}
        </Empty>
      )}
      {items.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button loading={items.isFetchingNextPage} onClick={() => items.fetchNextPage()}>
            {t('immich.load_more')}
          </Button>
        </div>
      )}
      <SendDialog imageId={sendId} open={sendId !== null} onClose={() => setSendId(null)} />
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t('immich.add_to_collection')}>
        {manual.length === 0 ? (
          <p className="text-sm text-muted">
            {t('immich.need_manual')}{' '}
            <Link to="/collections" className="font-semibold text-accent">
              {t('immich.go_library')}
            </Link>
          </p>
        ) : (
          <div className="space-y-2">
            {manual.map((c) => (
              <button key={c.id} className="flex w-full items-center justify-between rounded-2xl bg-surface-2 px-4 py-3 text-left font-semibold hover:bg-line/50" onClick={() => add(c)}>
                {c.name}
                <span className="text-sm font-normal text-muted">{tn('common.photos', c.itemCount)}</span>
              </button>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
