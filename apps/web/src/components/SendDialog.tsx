import { useEffect, useMemo, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { Eye, Send } from 'lucide-react';
import { api, type Crop, type FitMode, type Frame, type LocationMode, type WeatherLabel } from '../lib/api';
import { useAction, useFrames } from '../lib/hooks';
import { FrameMockup } from './FrameMockup';
import { useI18n, type MsgKey } from '../i18n';
import { BgPicker } from './BgPicker';
import { CaptionOptions } from './AssignmentEditor';
import { Button, Modal, Segmented, Spinner, cx } from './ui';

type Mode = 'auto' | 'crop' | 'contain' | 'blur';

const modeLabels: { value: Mode; label: MsgKey }[] = [
  { value: 'auto', label: 'fit.auto' },
  { value: 'crop', label: 'fit.crop' },
  { value: 'contain', label: 'fit.contain' },
  { value: 'blur', label: 'fit.blur' },
];

function aspectOf(f: Frame) {
  const s = Math.min(f.width, f.height);
  const l = Math.max(f.width, f.height);
  return f.orientation === 'landscape' ? l / s : s / l;
}

/**
 * A crop area we can use, or null. Before the cropper has a size (an image that is already
 * loaded when it mounts, measured at 0×0) react-easy-crop reports NaN; fed back as zoom or as
 * the initial area, NaN never equals itself and the cropper re-renders forever (#78).
 */
function usableArea(a: Crop | null | undefined): Crop | null {
  if (!a) return null;
  const ok = [a.x, a.y, a.w, a.h].every(Number.isFinite) && a.w > 0 && a.h > 0;
  return ok ? a : null;
}

export function SendDialog({ imageId, open, onClose, defaultFrameId }: { imageId: number | null; open: boolean; onClose: () => void; defaultFrameId?: number }) {
  const { t } = useI18n();
  const frames = useFrames();
  const [frameId, setFrameId] = useState<number | undefined>(defaultFrameId);
  const [mode, setMode] = useState<Mode>('auto');
  const [bg, setBg] = useState('#ffffff');
  const [showDate, setShowDate] = useState(false);
  const [showLocation, setShowLocation] = useState<LocationMode>('off');
  const [weather, setWeather] = useState<WeatherLabel | null>(null);
  const [hideHome, setHideHome] = useState(false);
  const [showText, setShowText] = useState(false);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Crop | null>(null);
  // Where the cropper starts: the saved crop, read once per image and Canvas (not the live area).
  const [initialArea, setInitialArea] = useState<Crop | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const frame = frames.data?.find((f) => f.id === frameId) ?? frames.data?.[0];

  useEffect(() => {
    if (!frameId && frames.data?.length) setFrameId(defaultFrameId ?? frames.data[0].id);
  }, [frames.data, frameId, defaultFrameId]);

  // Start each image+Canvas from scratch, then load any saved crop for that aspect.
  useEffect(() => {
    if (!open || !imageId || !frame) return;
    setPreview(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
    setInitialArea(null);
    let current = true;
    api.get<{ crop: Crop | null }>(`/api/images/${imageId}/crop?frameId=${frame.id}`).then((r) => {
      const saved = usableArea(r.crop);
      if (current && saved) {
        setMode('crop');
        setArea(saved);
        setInitialArea(saved);
      }
    });
    return () => {
      current = false;
    };
  }, [open, imageId, frame?.id]);

  useEffect(() => setPreview(null), [mode, bg, area, showDate, showLocation, hideHome, weather, showText, frame?.id]);

  const options = useMemo(() => {
    const date = {
      ...(showDate ? { showDate } : {}),
      ...(showLocation !== 'off' ? { showLocation, hideHomeCountry: hideHome } : {}),
      ...(weather && (weather.icon || weather.highLow || weather.rain) ? { weather } : {}),
      ...(showText ? { showText } : {}),
    };
    if (mode === 'crop' && area) return { fit: 'cover' as FitMode, crop: area, ...date };
    if (mode === 'contain') return { fit: 'contain' as FitMode, bg, crop: null, ...date };
    if (mode === 'blur') return { fit: 'blur' as FitMode, crop: null, ...date };
    return { fit: 'cover' as FitMode, crop: null, ...date };
  }, [mode, area, bg, showDate, showLocation, hideHome, weather, showText]);

  const showPreview = async () => {
    if (!imageId || !frame) return;
    setPreviewLoading(true);
    try {
      const blob = await api.post<Blob>('/api/render/preview', { imageId, frameId: frame.id, ...options });
      setPreview(URL.createObjectURL(blob));
    } finally {
      setPreviewLoading(false);
    }
  };

  const send = useAction(
    async () => {
      if (!imageId || !frame) throw new Error(t('send.pick_canvas'));
      if (mode === 'crop' && area) await api.put(`/api/images/${imageId}/crop`, { frameId: frame.id, crop: area });
      return api.post<{ method: 'push' | 'queued' }>(`/api/frames/${frame.id}/display`, { imageId, ...options });
    },
    {
      success: (r) =>
        t(
          r.method === 'push'
            ? frame?.wakeModel === 'cloud'
              ? 'send.sent_cloud'
              : 'send.sent'
            : frame?.capabilities.push === false
              ? 'send.queued_pull'
              : 'send.queued',
        ),
    },
  );

  const onCropComplete = (pct: Area) => {
    const next = usableArea({ x: pct.x / 100, y: pct.y / 100, w: pct.width / 100, h: pct.height / 100 });
    if (next) setArea(next);
  };
  const onCropChange = (c: { x: number; y: number }) => Number.isFinite(c.x) && Number.isFinite(c.y) && setCrop(c);
  const onZoomChange = (z: number) => Number.isFinite(z) && setZoom(z);
  const initialPct = useMemo(
    () => (initialArea ? { x: initialArea.x * 100, y: initialArea.y * 100, width: initialArea.w * 100, height: initialArea.h * 100 } : undefined),
    [initialArea],
  );

  return (
    <Modal open={open} onClose={onClose} title={t('send.title')} wide={mode === 'crop' ? true : 'md'}>
      {!frames.data ? (
        <Spinner />
      ) : frames.data.length === 0 ? (
        <p className="text-sm text-muted">{t('send.no_canvas')}</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap gap-2">
              {frames.data.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFrameId(f.id)}
                  className={cx(
                    'rounded-full border px-4 py-2 text-sm font-semibold transition',
                    f.id === frame?.id ? 'border-ink bg-ink text-paper' : 'border-line text-ink-2 hover:bg-surface-2',
                  )}
                >
                  {f.name}
                </button>
              ))}
            </div>
            <Segmented className="max-w-full overflow-x-auto scrollbar-none" value={mode} onChange={setMode} options={modeLabels.map((m) => ({ value: m.value, label: t(m.label) }))} />

            {mode === 'crop' && frame && imageId ? (
              <div className="relative h-[52dvh] overflow-hidden rounded-3xl bg-[#2a2926]">
                <Cropper
                  key={`${imageId}-${frame.id}-${initialArea ? 'saved' : 'new'}`}
                  image={`/api/images/${imageId}/preview`}
                  crop={crop}
                  zoom={zoom}
                  aspect={aspectOf(frame)}
                  onCropChange={onCropChange}
                  onZoomChange={onZoomChange}
                  onCropComplete={onCropComplete}
                  initialCroppedAreaPercentages={initialPct}
                  objectFit="contain"
                />
              </div>
            ) : (
              <p className="text-sm text-muted">
                {mode === 'auto' && t('send.auto_hint')}
                {mode === 'contain' && t('send.contain_hint')}
                {mode === 'blur' && t('send.blur_hint')}
              </p>
            )}
            {mode === 'contain' && (
              <BgPicker value={bg} onChange={setBg} />
            )}
            <CaptionOptions
              showDate={showDate}
              onShowDate={setShowDate}
              location={showLocation}
              onLocation={setShowLocation}
              hideHome={hideHome}
              onHideHome={setHideHome}
              weather={weather}
              onWeather={setWeather}
              showText={showText}
              onShowText={setShowText}
              frameId={frame?.id}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {frame && (
              <div className="relative mx-auto w-full max-w-[240px]">
                <FrameMockup frame={{ ...frame, currentRender: null, currentImageId: imageId }} src={preview ?? (imageId ? `/api/images/${imageId}/thumb` : null)} />
                {previewLoading && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Spinner className="text-white" />
                  </div>
                )}
              </div>
            )}
            <p className="text-balance text-center text-xs text-muted">{t(preview ? 'send.preview_exact' : 'send.preview_thumb')}</p>
            <Button className="min-w-0" icon={<Eye className="size-4" />} onClick={showPreview} loading={previewLoading}>
              <span className="truncate">{t('send.preview')}</span>
            </Button>
            <Button
              variant="primary"
              size="lg"
              className="min-w-0"
              icon={<Send className="size-4" />}
              loading={send.isPending}
              onClick={() => send.mutate(undefined, { onSuccess: onClose })}
            >
              <span className="truncate">{t('send.send_to', { name: frame?.name ?? '' })}</span>
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
