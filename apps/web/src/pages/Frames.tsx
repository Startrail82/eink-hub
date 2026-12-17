import { useState, type HTMLAttributes, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpDown, BatteryFull, BatteryLow, BatteryMedium, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Cloud, CloudDownload, Cpu, Frame as FrameIcon, GripVertical, MonitorSmartphone, Plus, Radar, Search, Tablet, Wifi, WifiOff } from 'lucide-react';
import { api, type DiscoveredFrame, type Frame, type FrameKind, type SwitchBotDevice } from '../lib/api';
import { dateTime, relativeTime } from '../lib/format';
import { useAction, useCollections, useFrames, useSettings } from '../lib/hooks';
import { useI18n } from '../i18n';
import { FrameMockup } from '../components/FrameMockup';
import { OrientationField, type Orientation } from '../components/OrientationField';
import { Button, Empty, Field, Modal, OptionCard, Pill, SectionTitle, Segmented, Spinner, inputClass } from '../components/ui';
import { Select } from '../components/Select';
import { PanelSizeFields, usePanelSize } from '../components/PanelSizeFields';
import { useIsAdmin } from '../lib/me';
import { moved, useSortable } from '../lib/useSortable';
import { PauseAllButtons, PausedPill, isPaused } from '../components/PauseControl';

export function Battery({ value, threshold = 20 }: { value: number | null; threshold?: number }) {
  if (value == null) return null;
  const Icon = value > 60 ? BatteryFull : value > threshold ? BatteryMedium : BatteryLow;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${value <= threshold ? 'text-accent' : 'text-muted'}`}>
      <Icon className="size-4" />
      {value}%
    </span>
  );
}

export function FrameStatus({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  if (frame.wakeModel === 'cloud')
    return (
      <Pill tone={frame.online ? 'ok' : undefined}>
        <Cloud className="size-3" /> {t('canvas.cloud')}
      </Pill>
    );
  if (frame.mode === 'pull')
    return (
      <Pill tone="ok">
        <CloudDownload className="size-3" /> Pull
      </Pill>
    );
  return frame.online ? (
    <Pill tone="ok">
      <Wifi className="size-3" /> {t('canvas.online')}
    </Pill>
  ) : (
    <Pill>
      <WifiOff className="size-3" /> {t('canvas.asleep')}
    </Pill>
  );
}

/** Which kind of frame it is, so a mixed collection of frames is easy to tell apart. */
export function KindPill({ kind }: { kind: FrameKind }) {
  const { t } = useI18n();
  const Icon = { bloomin8: FrameIcon, switchbot: Cloud, trmnl: Tablet, openframe: Cpu, virtual: MonitorSmartphone }[kind];
  return (
    <Pill>
      <Icon className="size-3" /> {t(`kind_short.${kind}`)}
    </Pill>
  );
}

/** Starts the text with a capital, so it reads as a sentence of its own. */
const sentence = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/** In Ordenar mode: what moves this Canvas, and its buttons to move it one place without dragging. */
type SortControls = { dragging: boolean; first: boolean; last: boolean; onEarlier: () => void; onLater: () => void; itemProps: HTMLAttributes<HTMLElement> };

function SortBar({ sort }: { sort: SortControls }) {
  const { t } = useI18n();
  const arrow = 'flex size-9 items-center justify-center rounded-full bg-surface text-ink shadow-sm transition hover:bg-line/50 disabled:opacity-30 disabled:pointer-events-none';
  return (
    <div className="absolute inset-x-4 top-4 flex items-center justify-between">
      {/* A finger drags from here only, so the page still scrolls when touched anywhere else. */}
      <span data-sort-handle className="flex size-9 cursor-grab touch-none items-center justify-center rounded-full bg-surface text-ink-2 shadow-sm active:cursor-grabbing" aria-hidden>
        <GripVertical className="size-5" />
      </span>
      <span className="flex gap-1.5">
        {/* One column on a phone: earlier is up. Side by side on wider screens: earlier is left. */}
        <button type="button" className={arrow} disabled={sort.first} onClick={sort.onEarlier} aria-label={t('canvas.move_earlier')} title={t('canvas.move_earlier')}>
          <ChevronUp className="size-5 sm:hidden" />
          <ChevronLeft className="hidden size-5 sm:block" />
        </button>
        <button type="button" className={arrow} disabled={sort.last} onClick={sort.onLater} aria-label={t('canvas.move_later')} title={t('canvas.move_later')}>
          <ChevronDown className="size-5 sm:hidden" />
          <ChevronRight className="hidden size-5 sm:block" />
        </button>
      </span>
    </div>
  );
}

function FrameCard({ frame, sort }: { frame: Frame; sort?: SortControls }) {
  const { t } = useI18n();
  const collections = useCollections();
  const threshold = useSettings().data?.batteryAlertThreshold;
  const col = collections.data?.find((c) => c.id === frame.assignment?.collectionId);
  const body = (
    <>
      {/* Every card's picture area is the same height, whatever the frame's shape, so the grid lines up. */}
      <div
        className={`relative flex h-[354px] items-center justify-center rounded-[32px] bg-surface-2/60 px-8 pt-10 pb-6 transition group-hover:bg-surface-2 ${sort ? 'outline-2 -outline-offset-2 outline-dashed outline-line' : ''} ${sort?.dragging ? 'bg-surface-2 outline-ink' : ''}`}
      >
        {sort && <SortBar sort={sort} />}
        <FrameMockup frame={frame} fitHeight="288px" className="max-w-[220px] transition group-hover:-translate-y-1" />
      </div>
      <div className="mt-4 px-1">
        <div className="flex items-center justify-between gap-3">
          <h3 className="min-w-0 truncate text-[17px] font-bold">{frame.name}</h3>
          <span className="flex shrink-0 gap-1">
            <PausedPill frame={frame} />
            <KindPill kind={frame.kind} />
            <FrameStatus frame={frame} />
          </span>
        </div>
        {/* The schedule on the left, the battery on the right of the same line. */}
        <div className="mt-0.5 flex items-start justify-between gap-3">
          <p className="min-w-0 break-words text-[13px] text-muted">{col ? col.name : t('canvas.no_schedule')}</p>
          <span className="shrink-0">
            <Battery value={frame.battery} threshold={threshold} />
          </span>
        </div>
        {isPaused(frame) ? (
          <p className="text-[13px] text-muted">{frame.pausedUntil ? t('pause.banner', { date: dateTime(frame.pausedUntil) }) : t('pause.banner_forever')}</p>
        ) : frame.mode === 'pull' && frame.nextWake ? (
          <p className="text-[13px] text-muted">{sentence(t('canvas.next_wake_short', { when: relativeTime(frame.nextWake) }))}</p>
        ) : null}
      </div>
    </>
  );
  // While ordering, a card is not a link: a click there would open the Canvas mid-drag.
  return sort ? (
    <div {...sort.itemProps} className={`relative block cursor-grab select-none transition ${sort.dragging ? 'z-10 scale-[1.02] opacity-80' : ''}`}>
      {body}
    </div>
  ) : (
    <Link to={`/frames/${frame.id}`} className="group block">
      {body}
    </Link>
  );
}

/** The project's website (GitHub Pages). */
export const DOCS_URL = 'https://yayitazale.github.io/eink-hub/';

function SwitchBotForm({
  name,
  setName,
  loading,
  onAdd,
}: {
  name: string;
  setName: (v: string) => void;
  loading: boolean;
  onAdd: (b: { token: string; secret: string; deviceId: string; size: string }) => void;
}) {
  const { t } = useI18n();
  const [token, setToken] = useState('');
  const [secret, setSecret] = useState('');
  const [devices, setDevices] = useState<SwitchBotDevice[] | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [size, setSize] = useState<'7.3' | '13.3' | '31.5'>('13.3');
  const find = useAction(() => api.post<SwitchBotDevice[]>('/api/switchbot/devices', { token, secret }), { invalidate: [] });
  const found = (d: SwitchBotDevice[]) => {
    setDevices(d);
    if (!d[0]) return;
    setDeviceId(d[0].deviceId);
    if (!name) setName(d[0].deviceName);
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        {t('canvas.switchbot_hint')}{' '}
        <a className="font-semibold text-accent" href={DOCS_URL + 'devices/switchbot'} target="_blank" rel="noreferrer">
          {t('canvas.docs_link')}
        </a>
      </p>
      <Field label="Token">
        <input className={inputClass} value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
      </Field>
      <Field label="Secret">
        <input className={inputClass} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />
      </Field>
      <Button className="w-full" icon={<Search className="size-4" />} disabled={!token || !secret} loading={find.isPending} onClick={() => find.mutate(undefined, { onSuccess: found })}>
        {t('canvas.switchbot_find')}
      </Button>
      {devices && devices.length === 0 && <p className="text-sm text-muted">{t('canvas.switchbot_none')}</p>}
      {devices && devices.length > 0 && (
        <>
          <Field label={t('canvas.switchbot_device')} group>
            <Select aria-label={t('canvas.switchbot_device')} value={deviceId} onChange={setDeviceId} options={devices.map((d) => ({ value: d.deviceId, label: `${d.deviceName} (${d.deviceType})` }))} />
          </Field>
          <Field label={t('canvas.switchbot_size')} group>
            <Segmented
              fill
              value={size}
              onChange={setSize}
              options={[
                { value: '7.3', label: '7.3″' },
                { value: '13.3', label: '13.3″' },
                { value: '31.5', label: '31.5″' },
              ]}
            />
          </Field>
          <Field label={t('common.name')}>
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Button variant="primary" className="w-full" disabled={!deviceId} loading={loading} onClick={() => onAdd({ token, secret, deviceId, size })}>
            {t('canvas.add')}
          </Button>
        </>
      )}
    </div>
  );
}

function DiyForm({
  name,
  setName,
  loading,
  onAdd,
}: {
  name: string;
  setName: (v: string) => void;
  loading: boolean;
  onAdd: (b: { width: number; height: number }) => void;
}) {
  const { t } = useI18n();
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(480);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        {t('canvas.diy_hint')}{' '}
        <a className="font-semibold text-accent" href={DOCS_URL + 'diy/protocol'} target="_blank" rel="noreferrer">
          {t('canvas.docs_link')}
        </a>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('canvas.width')}>
          <input type="number" className={inputClass} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
        </Field>
        <Field label={t('canvas.height')}>
          <input type="number" className={inputClass} value={height} onChange={(e) => setHeight(Number(e.target.value))} />
        </Field>
      </div>
      <Field label={t('canvas.name_optional')}>
        <input className={inputClass} placeholder="ESP32" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Button variant="primary" className="w-full" disabled={!width || !height} loading={loading} onClick={() => onAdd({ width, height })}>
        {t('canvas.add')}
      </Button>
    </div>
  );
}

/**
 * Right after adding a BLOOMIN8 that answered without its resolution (some firmware leaves it out):
 * its screen size, so pictures are made at the right resolution from the start.
 */
function PanelSizeStep({ frame, onDone }: { frame: Frame; onDone: () => void }) {
  const { t } = useI18n();
  // Nothing typed yet: the resolution starts from the detected size (EL285… = 28.5", 2160 × 3060), to confirm.
  const panel = usePanelSize(frame, { prefill: true });
  const save = useAction(() => api.patch(`/api/frames/${frame.id}`, panel.payload), { success: t('common.saved') });
  return (
    <div className="space-y-4">
      <div>
        <p className="font-semibold">{t('canvas.panel_size_title')}</p>
        <p className="text-xs text-muted">{t('canvas.panel_size_hint')}</p>
      </div>
      <PanelSizeFields panel={panel} />
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onDone })}>
          {t('common.save')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('canvas.panel_size_later')}
        </Button>
      </div>
    </div>
  );
}

/** A BLOOMIN8 that answered when added but didn't say its resolution. Asleep: it may still report it on waking. */
const needsPanelSize = (f: Frame) => f.kind === 'bloomin8' && f.online && !f.resolutionReported;

function AddFrameDialog({ open, onClose: close }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [host, setHost] = useState('');
  const [name, setName] = useState('');
  const [found, setFound] = useState<DiscoveredFrame[] | null>(null);
  const [manual, setManual] = useState(false);
  // A Canvas picked from the search results, waiting for its name to be confirmed.
  const [picked, setPicked] = useState<DiscoveredFrame | null>(null);
  const pick = (f: DiscoveredFrame | null) => {
    setPicked(f);
    setOrientation('portrait');
    setName(f?.name ?? '');
    setManual(false);
  };
  const [brand, setBrandState] = useState<FrameKind>('bloomin8');
  // Asked up front so the welcome picture comes out the right way. BLOOMIN8s usually hang
  // portrait; SwitchBot and TRMNL panels are landscape. DIY frames take it from their size.
  const [orientation, setOrientation] = useState<Orientation>('portrait');
  const setBrand = (b: FrameKind) => {
    setBrandState(b);
    setOrientation(b === 'switchbot' || b === 'trmnl' ? 'landscape' : 'portrait');
  };
  // A Canvas just added that still needs its screen size.
  const [sizing, setSizing] = useState<Frame | null>(null);
  const onClose = () => {
    setSizing(null);
    close();
  };
  const addedBloomin8 = (f: Frame) => (needsPanelSize(f) ? setSizing(f) : onClose());
  const nav = useNavigate();
  const add = useAction((b: { kind?: FrameKind; host?: string; name?: string } & Record<string, unknown>) => api.post<Frame>('/api/frames', b), {
    success: t('canvas.added'),
  });
  // DIY, TRMNL and Virtual frames need their token or link next, which lives on the detail page.
  const addAndOpen = (b: Parameters<typeof add.mutate>[0]) =>
    add.mutate(b, { onSuccess: (f) => (f.capabilities.push ? onClose() : nav(`/frames/${f.id}?tab=connection`)) });
  // mDNS and a subnet scan together: mDNS can't cross Docker's bridge network, the scan can.
  const discover = useAction(() => api.post<DiscoveredFrame[]>('/api/frames/discover', { scan: true }), { invalidate: [] });


  if (sizing)
    return (
      <Modal open={open} onClose={onClose} title={t('canvas.add')}>
        <PanelSizeStep frame={sizing} onDone={onClose} />
      </Modal>
    );

  return (
    <Modal open={open} onClose={onClose} title={t('canvas.add')}>
      <div className="space-y-5">
        <div className="rounded-3xl bg-surface-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-48 flex-1">
              <p className="font-semibold">{t('canvas.discover')}</p>
              <p className="text-xs text-muted">{t('canvas.discover_hint')}</p>
            </div>
            <Button size="sm" icon={<Radar className="size-4" />} loading={discover.isPending} onClick={() => discover.mutate(undefined, { onSuccess: setFound })}>
              {t('canvas.search')}
            </Button>
          </div>
          {found && (
            <div className="mt-3 space-y-2">
              {found.length === 0 && <p className="text-sm text-muted">{t('canvas.none_found')}</p>}
              {found.map((f) => (
                <div
                  key={f.host}
                  className={`flex items-center justify-between rounded-2xl bg-surface px-4 py-2.5 ${picked?.host === f.host ? 'ring-2 ring-ink' : ''}`}
                >
                  <div>
                    <p className="text-sm font-semibold">{f.name}</p>
                    <p className="text-xs text-muted">
                      {f.host}
                      {f.info.width && f.info.height ? ` · ${String(f.info.width)}×${String(f.info.height)}` : ''}
                    </p>
                  </div>
                  {picked?.host === f.host ? (
                    <Button size="sm" variant="ghost" onClick={() => pick(null)}>
                      {t('common.cancel')}
                    </Button>
                  ) : (
                    <Button size="sm" variant="primary" onClick={() => pick(f)}>
                      {t('common.add')}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        {picked ? (
          <div className="space-y-3">
            <Field label={t('common.name')}>
              <input className={inputClass} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <OrientationField value={orientation} onChange={setOrientation} />
            <Button
              variant="primary"
              className="w-full"
              loading={add.isPending}
              onClick={() => add.mutate({ host: picked.host, name: name.trim() || picked.name, orientation }, { onSuccess: addedBloomin8 })}
            >
              {t('common.save')}
            </Button>
          </div>
        ) : manual ? (
          <>
          <div className="space-y-3">
            <p className="text-[13px] font-semibold text-ink-2">{t('canvas.brand')}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup">
              <OptionCard
                selected={brand === 'bloomin8'}
                onSelect={() => setBrand('bloomin8')}
                icon={<FrameIcon className="size-6" />}
                title="BLOOMIN8"
                hint={t('canvas.brand_bloomin8_hint')}
              />
              <OptionCard
                selected={brand === 'switchbot'}
                onSelect={() => setBrand('switchbot')}
                icon={<Cloud className="size-6" />}
                title="SwitchBot"
                hint={t('canvas.brand_switchbot_hint')}
              />
              <OptionCard
                selected={brand === 'trmnl'}
                onSelect={() => setBrand('trmnl')}
                icon={<Tablet className="size-6" />}
                title="TRMNL"
                hint={t('canvas.brand_trmnl_hint')}
              />
              <OptionCard
                selected={brand === 'openframe'}
                onSelect={() => setBrand('openframe')}
                icon={<Cpu className="size-6" />}
                title={t('canvas.brand_diy')}
                hint={t('canvas.brand_diy_hint')}
              />
              <OptionCard
                selected={brand === 'virtual'}
                onSelect={() => setBrand('virtual')}
                icon={<MonitorSmartphone className="size-6" />}
                title={t('canvas.brand_virtual')}
                hint={t('canvas.brand_virtual_hint')}
              />
            </div>
          </div>
          {brand !== 'openframe' && brand !== 'virtual' && <OrientationField value={orientation} onChange={setOrientation} />}
          {brand === 'bloomin8' ? (
            <div className="space-y-3">
              <Field label={t('canvas.ip')} hint={t('canvas.ip_hint')}>
                <input className={inputClass} placeholder="192.168.1.50" value={host} onChange={(e) => setHost(e.target.value)} />
              </Field>
              <Field label={t('canvas.name_optional')}>
                <input className={inputClass} placeholder={t('canvas.name_placeholder')} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Button variant="primary" className="w-full" disabled={!host} loading={add.isPending} onClick={() => add.mutate({ host, name, orientation }, { onSuccess: addedBloomin8 })}>
                {t('canvas.add')}
              </Button>
            </div>
          ) : brand === 'switchbot' ? (
            <SwitchBotForm name={name} setName={setName} loading={add.isPending} onAdd={(b) => add.mutate({ kind: 'switchbot', name, orientation, ...b }, { onSuccess: onClose })} />
          ) : brand === 'trmnl' ? (
            <div className="space-y-3">
              <p className="text-xs text-muted">{t('canvas.trmnl_hint')}</p>
              <Field label={t('canvas.mac')} hint={t('canvas.mac_hint')}>
                <input className={inputClass} placeholder="AA:BB:CC:DD:EE:FF" value={host} onChange={(e) => setHost(e.target.value)} />
              </Field>
              <Field label={t('canvas.name_optional')}>
                <input className={inputClass} placeholder="TRMNL" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Button variant="primary" className="w-full" disabled={!host.trim()} loading={add.isPending} onClick={() => addAndOpen({ kind: 'trmnl', mac: host, name, orientation })}>
                {t('canvas.add')}
              </Button>
            </div>
          ) : brand === 'openframe' ? (
            <DiyForm name={name} setName={setName} loading={add.isPending} onAdd={(b) => addAndOpen({ kind: 'openframe', name, ...b })} />
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted">{t('canvas.virtual_hint')}</p>
              <Field label={t('canvas.name_optional')}>
                <input className={inputClass} placeholder={t('canvas.brand_virtual')} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Button variant="primary" className="w-full" loading={add.isPending} onClick={() => addAndOpen({ kind: 'virtual', name })}>
                {t('canvas.add')}
              </Button>
            </div>
          )}
          </>
        ) : (
          <Button className="w-full" icon={<Plus className="size-4" />} onClick={() => setManual(true)}>
            {t('canvas.add_manually')}
          </Button>
        )}
      </div>
    </Modal>
  );
}

export function Frames() {
  const frames = useFrames();
  const [adding, setAdding] = useState(false);
  const [sorting, setSorting] = useState(false);
  const { t, tn } = useI18n();
  const admin = useIsAdmin();
  const qc = useQueryClient();
  const saveOrder = useAction((ids: number[]) => api.put<Frame[]>('/api/frames/order', { ids }));
  // Shown in the new order at once; the server's answer (or a failure) refreshes it.
  const reorder = (list: Frame[]) => {
    qc.setQueryData(['frames'], list);
    saveOrder.mutate(list.map((f) => f.id));
  };
  const sortable = useSortable(frames.data ?? [], (f) => f.id, reorder);
  const list = sorting ? sortable.list : (frames.data ?? []);
  const canSort = admin && list.length > 1;
  return (
    <>
      <SectionTitle
        title={t('canvas.mine')}
        subtitle={frames.data ? tn('canvas.count', frames.data.length) : undefined}
        action={
          !admin ? (
            !!frames.data?.length && (
              <div className="flex flex-wrap gap-2">
                <PauseAllButtons frames={frames.data} />
              </div>
            )
          ) : sorting ? (
            <Button variant="primary" icon={<Check className="size-4" />} onClick={() => setSorting(false)}>
              {t('canvas.reorder_done')}
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <PauseAllButtons frames={frames.data ?? []} />
              {canSort && (
                <Button icon={<ArrowUpDown className="size-4" />} onClick={() => setSorting(true)}>
                  {t('canvas.reorder')}
                </Button>
              )}
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
                {t('canvas.add')}
              </Button>
            </div>
          )
        }
      />
      {sorting && <p className="-mt-2 mb-5 text-sm text-muted">{t('canvas.reorder_hint')}</p>}
      {frames.isLoading ? (
        <Spinner />
      ) : list.length ? (
        <div className="grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((f, i) => (
            <FrameCard
              key={f.id}
              frame={f}
              sort={
                sorting && canSort
                  ? {
                      dragging: sortable.dragging === f.id,
                      first: i === 0,
                      last: i === list.length - 1,
                      onEarlier: () => reorder(moved(list, i, i - 1)),
                      onLater: () => reorder(moved(list, i, i + 1)),
                      itemProps: sortable.itemProps(f.id),
                    }
                  : undefined
              }
            />
          ))}
        </div>
      ) : (
        <Empty icon={<FrameIcon className="size-6" />} title={t('canvas.empty')}>
          {t('canvas.empty_hint')}
        </Empty>
      )}
      {/* Mounted only while open, so it starts fresh every time. */}
      {adding && <AddFrameDialog open onClose={() => setAdding(false)} />}
    </>
  );
}
