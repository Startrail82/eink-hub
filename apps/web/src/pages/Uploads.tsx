import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FolderPlus, ImagePlus, Send, Trash2, Upload } from 'lucide-react';
import { api, type Image } from '../lib/api';
import { useI18n } from '../i18n';
import { useAction, useSettings } from '../lib/hooks';
import { PhotoGrid } from '../components/PhotoGrid';
import { useSourceItems, type Picking } from './Immich';
import { SendDialog } from '../components/SendDialog';
import { Button, Empty, Spinner, useConfirm, useToast } from '../components/ui';

/**
 * The Uploads source: the pictures you put on the hub yourself. Upload new ones (they come out
 * selected) or pick earlier ones, then `picking` says what the chosen pictures are for.
 */
export function UploadsSource({ picking }: { picking: Picking }) {
  const { t, tn } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const enabled = useSettings().data?.uploadsEnabled ?? true;
  const fileRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(new Set<number>());
  const [sendId, setSendId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  // The pictures come from the generic browse API of the Uploads source, like Immich's.
  const items = useSourceItems('uploads', {});
  const uploads = items.data?.pages.flatMap((p) => p.items) ?? [];
  const invalidate = [['sources', 'uploads'], ['images'], ['collections']];
  const done = () => setSelected(new Set());
  const remove = useAction(() => Promise.all([...selected].map((id) => api.del(`/api/images/${id}`))), { success: t('sources.deleted'), invalidate });

  const upload = async (files: FileList | null) => {
    if (!files?.length || !enabled) return;
    setUploading(true);
    try {
      const form = new FormData();
      for (const f of Array.from(files)) form.append('files', f, f.name);
      const created = await api.post<Image[]>('/api/images', form);
      toast(tn('library.uploaded', files.length), 'ok');
      // What you just uploaded is what you want: it comes out selected.
      setSelected((s) => new Set([...s, ...created.map((i) => i.id)]));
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

  return (
    <div
      onDragOver={(e) => enabled && e.preventDefault()}
      onDrop={(e) => {
        if (!enabled) return;
        e.preventDefault();
        upload(e.dataTransfer.files);
      }}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{t(enabled ? 'sources.uploads_hint' : 'sources.uploads_off')}</p>
        {enabled && (
          <>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
            <Button variant="primary" icon={<Upload className="size-4" />} loading={uploading} onClick={() => fileRef.current?.click()}>
              {t('library.upload')}
            </Button>
          </>
        )}
      </div>
      {selected.size > 0 && (
        <div className="sticky top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-3xl bg-ink px-5 py-2.5 text-paper shadow-lift sm:rounded-full">
          <span className="text-sm font-semibold">{tn('common.selected', selected.size)}</span>
          <div className="flex flex-wrap gap-2">
            {selected.size === 1 && (
              <Button size="sm" icon={<Send className="size-3.5" />} onClick={() => setSendId([...selected][0])}>
                {t('device.show')}
              </Button>
            )}
            <Button size="sm" icon={<FolderPlus className="size-3.5" />} loading={picking.busy} onClick={() => picking.onPick([...selected].map(String), '')}>
              {picking.pickLabel(selected.size)}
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
          {enabled && t('sources.uploads_empty_hint')}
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
    </div>
  );
}
