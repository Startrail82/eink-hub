import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Bluetooth, Check, Copy, Download, Eraser, Image as ImageIcon, KeyRound, Link2, Moon, Pause, Play, Plus, RefreshCw, RotateCcw, Send, SkipForward, Smartphone, ThumbsUp, Trash2, Unlink } from 'lucide-react';
import { api, thumbUrl, type Assignment, type Frame, type FrameAppearance, type HistoryEntry, type ImageFormat, type Place, type Schedule } from '../lib/api';
import { LocationPicker } from '../components/LocationPicker';
import { FRAME_COLORS, FRAME_STYLES, formatCm, frameGeometry, withDefaults } from '../lib/frameGeometry';
import { PanelSizeFields, usePanelSize } from '../components/PanelSizeFields';
import { clock, dateTime, formatBytes, formatPercent, relativeTime } from '../lib/format';
import { useAction, useBleStatus, useFrame, useSettings } from '../lib/hooks';
import { phoneWakeSupport } from '../lib/webBluetooth';
import { copyText } from '../lib/clipboard';
import { PhoneWakeSheet } from '../components/PhoneWakeSheet';
import { SendDialog } from '../components/SendDialog';
import { useI18n, type MsgKey, type TFunction } from '../i18n';
import { OrientationField } from '../components/OrientationField';
import { FrameMockup } from '../components/FrameMockup';
import { EditableTitle } from '../components/EditableTitle';
import { AssignmentEditor } from '../components/AssignmentEditor';
import { PlanCard } from '../components/PlanCard';
import { Timeline } from '../components/Timeline';
import { StatsTab } from '../components/StatsTab';
import { SchedulePicker } from '../components/SchedulePicker';
import { Button, Card, Field, Modal, Pill, Segmented, Spinner, Toggle, cx, inputClass, useConfirm } from '../components/ui';
import { Battery, DOCS_URL, FrameStatus, KindPill } from './Frames';
import { Select } from '../components/Select';
import { useIsAdmin } from '../lib/me';
import { PauseDialog, PausedBanner, isPaused } from '../components/PauseControl';

/**
 * A Canvas action as a tile: icon over a small label. A long label wraps, and a single long word
 * (Réinitialiser, Перезагрузить) is hyphenated in the page's language (or, where the browser
 * can't, broken), so the row never breaks. The tiles share one height (grid stretch) and keep
 * their content at the top, so every icon stays level when a label wraps.
 */
const actionTile = 'h-auto! min-w-0 flex-col justify-start! gap-1! rounded-2xl! px-1! py-2 text-[11px]! leading-tight whitespace-normal! text-center hyphens-auto [overflow-wrap:anywhere]';

type Tab = 'timeline' | 'schedule' | 'mode' | 'connection' | 'history' | 'stats' | 'device' | 'settings';
const TABS: Tab[] = ['timeline', 'schedule', 'mode', 'connection', 'history', 'stats', 'device', 'settings'];

export function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div>
      {/* Long values (IPs, hostnames, SSIDs) wrap instead of overlapping the next column. */}
      <div className="mt-0.5 text-sm font-semibold [overflow-wrap:anywhere]">{value ?? '—'}</div>
    </div>
  );
}

/** A value with a smaller, muted line under it. */
export function TwoLines({ main, sub }: { main: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <>
      {main}
      {sub && <span className="block text-xs font-medium text-muted">{sub}</span>}
    </>
  );
}

/** When the schedule changes the photo next: pull frames on their next wake, push ones at the schedule's time. */
function NextChange({ frame: f }: { frame: Frame }) {
  const { t } = useI18n();
  if (!f.assignments.length) return <>—</>;
  if (isPaused(f)) return <TwoLines main={t('pause.pill')} sub={f.pausedUntil ? t('pause.until', { date: dateTime(f.pausedUntil) }) : undefined} />;
  const running = f.assignments.filter((x) => x.enabled);
  if (!running.length) return <>{t('scheduleView.paused')}</>;
  // With several schedules: the one that changes first (one waiting for the Canvas counts as first).
  const a = running.reduce((x, y) => ((x.nextChange ?? 0) <= (y.nextChange ?? 0) ? x : y));
  const next = f.mode === 'pull' && f.assignments.length <= 1 ? f.nextWake : a.nextChange;
  // No time yet, or already past: it waits for the Canvas.
  if (next === null || next < Date.now() - 60_000)
    return <TwoLines main={t('detail.pending')} sub={t(f.mode === 'pull' ? 'detail.when_wakes' : 'detail.when_responds')} />;
  return <TwoLines main={relativeTime(next)} sub={dateTime(next)} />;
}

/** The schedules of this Canvas (the coming week is a tab of its own). */
function PlansTab({ frame: f }: { frame: Frame }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-6">
      {f.assignments.length === 0 ? (
        // The first one: straight into the form, as before.
        <AssignmentEditor frame={f} />
      ) : (
        <div className="space-y-3">
          {f.assignments.map((a) => (
            <PlanCard key={a.id} frame={f} assignment={a} showFrame={false} />
          ))}
          <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
            {t('plan.add')}
          </Button>
        </div>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title={`${t('plan.add')} · ${f.name}`}>
        {/* Once saved, on to the new schedule's own page. */}
        {adding && <AssignmentEditor frame={f} onSaved={(s) => navigate(`/schedule/${s.assignment.id}`)} />}
      </Modal>
    </div>
  );
}

/** Free storage on the Canvas: share of the card first, the absolute size beside it. */
function FreeSpace({ free, total }: { free: number; total: number }) {
  if (!free) return null;
  if (!total) return <>{formatBytes(free)}</>;
  return (
    <>
      {formatPercent(free, total)} <span className="font-normal text-muted">· {formatBytes(free)}</span>
    </>
  );
}

function ModeTab({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const settings = useSettings();
  const [mode, setMode] = useState(frame.mode);
  const [url, setUrl] = useState('');
  const [pullSchedule, setPullSchedule] = useState<Schedule>(frame.pullSchedule);
  const [scheduleOk, setScheduleOk] = useState(true);
  // Prefill with the detected LAN URL once settings load; stays editable.
  useEffect(() => {
    if (!url && settings.data?.localUrl) setUrl(settings.data.localUrl);
  }, [settings.data?.localUrl]);

  // Saving applies the selected mode. Only a mode or URL change is written to the device (which
  // must be awake); the fallback schedule lives in the hub and is picked up on the next wake.
  const save = useAction(
    () => {
      const localUrl = url || window.location.origin;
      if (mode === 'pull' && frame.mode === 'pull' && localUrl === settings.data?.localUrl) {
        return api.patch(`/api/frames/${frame.id}`, { pullSchedule });
      }
      return api.post(`/api/frames/${frame.id}/pull`, { enabled: mode === 'pull', localUrl, pullSchedule });
    },
    { success: t('mode.updated') },
  );
  const detected = url && url === settings.data?.localUrl;
  const unchangedPush = mode === 'push' && frame.mode === 'push';

  const card = (value: Frame['mode'], title: string, desc: string) => {
    // "Scheduled pull · recommended": the part after the dot is a hint, not the name.
    const [name, hint] = title.split(' · ');
    return (
      <button
        type="button"
        onClick={() => setMode(value)}
        aria-pressed={mode === value}
        className={cx(
          'rounded-3xl border-2 p-5 text-left transition',
          mode === value ? 'border-ink bg-surface-2' : 'border-line hover:border-ink/30',
        )}
      >
        <span className="flex flex-wrap-reverse items-center justify-between gap-x-2 gap-y-1.5">
          <span className="font-bold whitespace-nowrap">{name}</span>
          {/* One chip: the mode in use says so; otherwise the recommended one says that. */}
          <span className="ml-auto">
            {frame.mode === value ? (
              <Pill tone="ok">{t('mode.current')}</Pill>
            ) : (
              hint && (
                // The selected card is surface-2 too, so lift the pill off it.
                <Pill className={mode === value ? 'bg-surface!' : undefined}>
                  <ThumbsUp className="size-3" /> {hint.charAt(0).toLocaleUpperCase() + hint.slice(1)}
                </Pill>
              )
            )}
          </span>
        </span>
        <span className="mt-1 block text-sm text-muted">{desc}</span>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">{t('mode.select_hint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {card('push', 'Push', t('mode.push_desc'))}
        {card('pull', t('mode.pull_title'), t('mode.pull_desc'))}
      </div>

      {mode === 'push' ? (
        <p className="rounded-2xl bg-surface-2 p-4 text-sm text-ink-2">{t('mode.push_config')}</p>
      ) : (
        <div className="space-y-4 rounded-3xl border border-line p-4">
          <Field label={t('mode.hub_url')} hint={detected ? t(`localUrl.${settings.data!.localUrlSource}` as MsgKey) : t('mode.hub_url_hint')}>
            <input className={inputClass} placeholder="http://192.168.1.10:8080" value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
          <div>
            <SchedulePicker value={pullSchedule} onChange={setPullSchedule} onValidity={setScheduleOk} label={t('mode.fallback_label')} />
            <p className="mt-2 text-xs text-muted">{t('mode.fallback_hint')}</p>
          </div>
        </div>
      )}

      {!unchangedPush && <p className="text-xs text-muted">{t('mode.wake_first')}</p>}
      <Button variant="primary" loading={save.isPending} disabled={unchangedPush || (mode === 'pull' && !scheduleOk)} onClick={() => save.mutate()}>
        {t('common.save')}
      </Button>
    </div>
  );
}

function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);
  // A tick for a moment when it is copied; if the browser refuses, the text is left selected to copy by hand.
  const copy = async () => {
    if (await copyText(value)) setCopied(true);
    else input.current?.select();
  };
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <input ref={input} className={cx(inputClass, 'font-mono text-xs')} readOnly value={value} onFocus={(e) => e.target.select()} />
        <Button size="sm" variant="ghost" aria-label={t('common.copy')} onClick={copy}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </Button>
      </div>
    </Field>
  );
}

const FORMATS: { value: string; format: ImageFormat }[] = [
  { value: 'jpeg', format: { type: 'jpeg' } },
  { value: 'png', format: { type: 'png' } },
  { value: 'png:spectra6', format: { type: 'png', palette: 'spectra6' } },
  { value: 'png:acep7', format: { type: 'png', palette: 'acep7' } },
  { value: 'png:gray4', format: { type: 'png', palette: 'gray4' } },
  { value: 'bmp:bw', format: { type: 'bmp', palette: 'bw' } },
  { value: 'bmp', format: { type: 'bmp' } },
];
const formatKey = (f?: ImageFormat) => (f ? (f.palette ? `${f.type}:${f.palette}` : f.type) : '');
/** "PNG · Spectra 6", as in the format picker. */
const formatLabel = (f: ImageFormat | undefined, t: TFunction) =>
  f ? `${f.type.toUpperCase()}${f.palette ? ` · ${t(`palette.${f.palette}` as MsgKey)}` : ''}` : undefined;

const VIRTUAL_LOOKS: { value: string; format: ImageFormat }[] = [
  { value: 'jpeg', format: { type: 'jpeg' } },
  { value: 'png:spectra6', format: { type: 'png', palette: 'spectra6' } },
  { value: 'png:acep7', format: { type: 'png', palette: 'acep7' } },
  { value: 'png:gray4', format: { type: 'png', palette: 'gray4' } },
  { value: 'png:bw', format: { type: 'png', palette: 'bw' } },
];

/** "Android · Chrome", from a browser's user agent: enough to recognise the paired screen. */
function deviceName(ua?: string) {
  if (!ua) return '';
  const os = [
    [/CrKey/, 'Chromecast'],
    [/Tizen|Web0S|webOS|SmartTV|SMART-TV|BRAVIA|AFT[A-Z]/, 'TV'],
    [/iPad/, 'iPad'],
    [/iPhone/, 'iPhone'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Mac OS X|Macintosh/, 'macOS'],
    [/CrOS/, 'ChromeOS'],
    [/Linux/, 'Linux'],
  ].find(([re]) => (re as RegExp).test(ua))?.[1];
  const browser = [
    [/Edg\//, 'Edge'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Silk/, 'Silk'],
    [/Firefox\//, 'Firefox'],
    [/Chrome\//, 'Chrome'],
    [/Safari\//, 'Safari'],
  ].find(([re]) => (re as RegExp).test(ua))?.[1];
  return [os, browser].filter(Boolean).join(' · ');
}

/** A Virtual frame: the screen paired with it, its links, how it looks and how big it is. */
function VirtualConnection({ frame, hub }: { frame: Frame; hub: string }) {
  const { t } = useI18n();
  const confirm = useConfirm();
  const kiosk = `${hub}/v/${frame.upstreamToken}`;
  const landscape = frame.orientation === 'landscape';
  const [look, setLook] = useState(formatKey(frame.config.format) || 'jpeg');
  const [sizeMode, setSizeMode] = useState<'auto' | 'manual'>(frame.config.sizeMode ?? 'auto');
  const [width, setWidth] = useState(landscape ? frame.height : frame.width);
  const [height, setHeight] = useState(landscape ? frame.width : frame.height);
  const save = useAction(
    () =>
      api.patch(`/api/frames/${frame.id}`, {
        config: { sizeMode, format: VIRTUAL_LOOKS.find((x) => x.value === look)?.format },
        ...(sizeMode === 'manual' ? { width, height, orientation: width > height ? 'landscape' : 'portrait' } : {}),
      }),
    { success: t('common.saved') },
  );
  const pair = useAction(() => api.post(`/api/frames/${frame.id}/pair`), { success: t('virtual.pairing_opened') });
  const unpair = useAction(() => api.post(`/api/frames/${frame.id}/unpair`), { success: t('virtual.unpaired') });
  const imageLink = useAction((enabled: boolean) => api.post(`/api/frames/${frame.id}/image-link`, { enabled }), {});
  const sizeOk = [width, height].every((n) => Number.isInteger(n) && n >= 100 && n <= 4096);
  const { pairedAt, pairedAgent, pairUntil, imageToken } = frame.config;
  const pairing = !!pairUntil && pairUntil > Date.now();

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">
        {t('virtual.intro')}{' '}
        <a className="font-semibold text-accent" href={`${DOCS_URL}devices/virtual`} target="_blank" rel="noreferrer">
          {t('canvas.docs_link')}
        </a>
      </p>
      <CopyField label={t('virtual.kiosk_link')} value={kiosk} hint={t('virtual.kiosk_link_hint')} />
      <div className="rounded-3xl bg-surface-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-48 flex-1">
            <p className="font-semibold">
              {pairedAt ? t('virtual.paired', { device: deviceName(pairedAgent) || t('virtual.a_browser') }) : t('virtual.not_paired')}
            </p>
            <p className="text-xs text-muted">
              {pairing
                ? t('virtual.pairing_until', { time: clock(pairUntil!) })
                : pairedAt
                  ? t('virtual.paired_since', { when: relativeTime(pairedAt) })
                  : t('virtual.pairing_closed')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!pairing && (
              <Button size="sm" icon={<Link2 className="size-4" />} loading={pair.isPending} onClick={() => pair.mutate(undefined)}>
                {t(pairedAt ? 'virtual.pair_other' : 'virtual.pair')}
              </Button>
            )}
            {(pairedAt || pairing) && (
              <Button
                size="sm"
                variant="ghost"
                icon={<Unlink className="size-4" />}
                loading={unpair.isPending}
                onClick={async () => (await confirm({ title: t('virtual.unpair'), message: t('virtual.unpair_confirm') })) && unpair.mutate(undefined)}
              >
                {t('virtual.unpair')}
              </Button>
            )}
          </div>
        </div>
      </div>
      <Toggle
        label={t('virtual.image_link')}
        hint={t('virtual.image_link_hint')}
        checked={!!imageToken}
        onChange={async (on) => (on || (await confirm({ title: t('virtual.image_link'), message: t('virtual.image_link_off_confirm') }))) && imageLink.mutate(on)}
      />
      {imageToken && (
        <div className="space-y-2">
          <CopyField label={t('virtual.image_link')} value={`${hub}/v/img/${imageToken}`} />
          <Button
            size="sm"
            variant="ghost"
            icon={<KeyRound className="size-4" />}
            loading={imageLink.isPending}
            onClick={async () => (await confirm({ title: t('virtual.image_link_renew'), message: t('virtual.image_link_renew_confirm') })) && imageLink.mutate(true)}
          >
            {t('virtual.image_link_renew')}
          </Button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('virtual.look')} hint={t('virtual.look_hint')} group>
          <Select
            aria-label={t('virtual.look')}
            value={look}
            onChange={setLook}
            options={VIRTUAL_LOOKS.map((x) => ({ value: x.value, label: x.format.palette ? t(`palette.${x.format.palette}` as MsgKey) : t('virtual.full_colour') }))}
          />
        </Field>
        <Field label={t('virtual.size')} hint={t(sizeMode === 'auto' ? 'virtual.size_auto_hint' : 'virtual.size_manual_hint')} group>
          <Select
            aria-label={t('virtual.size')}
            value={sizeMode}
            onChange={(v) => setSizeMode(v as 'auto' | 'manual')}
            options={[
              { value: 'auto', label: t('virtual.size_auto') },
              { value: 'manual', label: t('virtual.size_manual') },
            ]}
          />
        </Field>
      </div>
      {sizeMode === 'manual' && (
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('virtual.width')}>
            <input type="number" min={100} max={4096} className={inputClass} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
          </Field>
          <Field label={t('virtual.height')}>
            <input type="number" min={100} max={4096} className={inputClass} value={height} onChange={(e) => setHeight(Number(e.target.value))} />
          </Field>
        </div>
      )}
      <Button variant="primary" disabled={sizeMode === 'manual' && !sizeOk} loading={save.isPending} onClick={() => save.mutate()}>
        {t('common.save')}
      </Button>
    </div>
  );
}

/** How a non-BLOOMIN8 frame reaches the hub: token and URLs for DIY / TRMNL, credentials for SwitchBot. */
function ConnectionTab({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const settings = useSettings();
  const hub = (settings.data?.localUrl || window.location.origin).replace(/\/+$/, '');
  const [maxPoll, setMaxPoll] = useState(frame.config.maxPollMinutes ?? 60);
  const [format, setFormat] = useState(formatKey(frame.config.format) || (frame.kind === 'trmnl' ? 'bmp:bw' : 'jpeg'));
  const [token, setToken] = useState('');
  const [secret, setSecret] = useState('');
  const save = useAction(
    () =>
      api.patch(`/api/frames/${frame.id}`, {
        config:
          frame.kind === 'switchbot'
            ? { token, secret }
            : { maxPollMinutes: maxPoll, format: FORMATS.find((x) => x.value === format)?.format },
      }),
    { success: t('common.saved') },
  );

  if (frame.kind === 'virtual') return <VirtualConnection frame={frame} hub={hub} />;

  if (frame.kind === 'switchbot') {
    return (
      <div className="space-y-5">
        <p className="text-sm text-muted">{t('connection.switchbot_intro')}</p>
        <CopyField label={t('connection.device_id')} value={frame.config.deviceId ?? ''} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Token" hint={t('connection.secret_keep')}>
            <input className={inputClass} value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Secret" hint={t('connection.secret_keep')}>
            <input className={inputClass} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />
          </Field>
        </div>
        <Button variant="primary" disabled={!token && !secret} loading={save.isPending} onClick={() => save.mutate()}>
          {t('common.save')}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">
        {t(frame.kind === 'trmnl' ? 'connection.trmnl_intro' : 'connection.diy_intro')}{' '}
        <a className="font-semibold text-accent" href={DOCS_URL + (frame.kind === 'trmnl' ? 'devices/trmnl' : 'diy/protocol')} target="_blank" rel="noreferrer">
          {t('canvas.docs_link')}
        </a>
      </p>
      {frame.kind === 'trmnl' ? (
        <>
          <CopyField label={t('connection.server_url')} value={hub} hint={t('connection.trmnl_server_hint')} />
          <CopyField label="MAC" value={frame.deviceId ?? ''} />
        </>
      ) : (
        <>
          <CopyField label={t('connection.endpoint')} value={`${hub}/of/v1/display`} />
          <CopyField label="Token" value={frame.upstreamToken} hint={t('connection.token_hint')} />
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('connection.format')} hint={t('connection.format_hint')} group>
          <Select
            aria-label={t('connection.format')}
            value={format}
            onChange={setFormat}
            options={FORMATS.map((x) => ({ value: x.value, label: formatLabel(x.format, t)! }))}
          />
        </Field>
        <Field label={t('connection.max_poll')} hint={t('connection.max_poll_hint')}>
          <input type="number" min={1} max={1440} className={inputClass} value={maxPoll} onChange={(e) => setMaxPoll(Number(e.target.value))} />
        </Field>
      </div>
      {frame.config.notifyUrl && <Info label={t('connection.notify_url')} value={frame.config.notifyUrl} />}
      <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
        {t('common.save')}
      </Button>
    </div>
  );
}

function HistoryTab({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  // Tapping a past photo opens the usual send dialog, with this Canvas already picked.
  const [resendId, setResendId] = useState<number | null>(null);
  // Under ['frames', id] so whatever refreshes the frame (a wake, an action) refreshes this too.
  const history = useQuery({
    queryKey: ['frames', frame.id, 'history', frame.currentImageId],
    queryFn: () => api.get<HistoryEntry[]>(`/api/frames/${frame.id}/history`),
    placeholderData: keepPreviousData,
  });
  if (!history.data) return <Spinner />;
  if (!history.data.length) return <p className="text-sm text-muted">{t('history.empty')}</p>;
  return (
    <PhotoGrid>
      {history.data.map((h) => (
        <PhotoTile
          key={h.id}
          label={t('send.send_to', { name: frame.name })}
          onClick={() => setResendId(h.imageId)}
          thumb={<img src={thumbUrl(h.imageId)} alt="" className={tileThumb} loading="lazy" />}
          when={relativeTime(h.shownAt)}
          detail={`${h.method}${h.success === false ? ` · ${t('history.failed')}` : ''}${h.battery != null ? ` · ${h.battery}%` : ''}`}
        />
      ))}
      <SendDialog imageId={resendId} open={resendId !== null} onClose={() => setResendId(null)} defaultFrameId={frame.id} />
    </PhotoGrid>
  );
}

/** Pictures in a Canvas tab (History, its galleries). Sized by the card, not the window: on a wide screen these tabs sit in a narrow column. */
function PhotoGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-3">{children}</div>;
}

const tileThumb = 'aspect-[3/4] w-full rounded-2xl object-cover transition group-hover:brightness-90';

/** A picture that can go to the Canvas. Tapping it opens a dialog first: nothing is sent from here. */
function PhotoTile({ label, onClick, thumb, when, detail }: { label: string; onClick: () => void; thumb: React.ReactNode; when: string; detail: string }) {
  return (
    <div className="min-w-0">
      <button type="button" className="group relative block w-full rounded-2xl" aria-label={label} title={label} onClick={onClick}>
        {thumb}
        {/* Says it can be sent: on hover with a mouse, always on a touch screen. */}
        <span className="absolute right-1.5 bottom-1.5 flex size-7 items-center justify-center rounded-full bg-ink/80 text-paper transition pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-visible:opacity-100">
          <Send className="size-3.5" />
        </span>
      </button>
      <p className="mt-1 truncate text-[11px] font-semibold text-ink-2">{when}</p>
      <p className="truncate text-[11px] text-muted" title={detail}>
        {detail}
      </p>
    </div>
  );
}

const DEFAULT_GALLERY = 'default';

function DeviceTab({ frame }: { frame: Frame }) {
  const { t, tn } = useI18n();
  const confirm = useConfirm();
  const galleries = useQuery({
    queryKey: ['device-galleries', frame.id],
    queryFn: () => api.get<{ name: string; total: number; images: { name: string; time: number; imageId: number | null }[] }[]>(`/api/frames/${frame.id}/galleries`),
    retry: false,
  });
  const playlists = useQuery({
    queryKey: ['device-playlists', frame.id],
    queryFn: () => api.get<{ name: string; type: string; list: unknown[] }[]>(`/api/frames/${frame.id}/playlists`),
    retry: false,
  });
  const play = useAction((b: { gallery?: string; image?: string; playlist?: string }) => api.post(`/api/frames/${frame.id}/play`, b), {
    success: t('device.playing'),
  });
  const delGallery = useAction((name: string) => api.del(`/api/frames/${frame.id}/galleries/${encodeURIComponent(name)}`), {
    success: t('device.gallery_deleted'),
    invalidate: [['device-galleries', frame.id]],
  });

  const delImage = useAction(
    (i: { gallery: string; name: string }) => api.post(`/api/frames/${frame.id}/galleries/${encodeURIComponent(i.gallery)}/delete-image`, { image: i.name }),
    { success: t('device.image_deleted'), invalidate: [['device-galleries', frame.id]] },
  );

  // The firmware's built-in "default" gallery is rarely useful, so it starts hidden.
  const [showDefault, setShowDefault] = useState(false);
  const [openImage, setOpenImage] = useState<{ gallery: string; name: string; imageId: number | null } | null>(null);

  if (galleries.isError) return <p className="text-sm text-muted">{t('device.unreachable')}</p>;
  if (!galleries.data) return <Spinner />;
  const hasDefault = galleries.data.some((g) => g.name === DEFAULT_GALLERY);
  const shownGalleries = showDefault ? galleries.data : galleries.data.filter((g) => g.name !== DEFAULT_GALLERY);
  return (
    <div className="space-y-6">
      <div>
        <h4 className="mb-2 font-bold">{t('device.galleries')}</h4>
        <div className="space-y-2">
          {shownGalleries.map((g) => (
            <details key={g.name} className="rounded-2xl bg-surface-2 px-4 py-3">
              <summary className="flex cursor-pointer items-center justify-between gap-2">
                <span className="min-w-0 truncate font-semibold">
                  {g.name} <span className="text-sm font-normal text-muted">· {tn('common.photos', g.total)}</span>
                </span>
                <span className="flex shrink-0 gap-1" onClick={(e) => e.preventDefault()}>
                  <Button
                    size="sm"
                    icon={<Play className="size-3.5" />}
                    title={t('device.play_on_canvas')}
                    aria-label={t('device.play_on_canvas')}
                    onClick={() => play.mutate({ gallery: g.name })}
                  >
                    {t('device.play')}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    aria-label={t('common.delete')}
                    onClick={async () =>
                      (await confirm({ title: t('common.delete'), message: t('device.confirm_delete_gallery', { name: g.name }) })) && delGallery.mutate(g.name)
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </span>
              </summary>
              {/* Tapping a picture previews it here; only the dialog's button changes the Canvas. */}
              <div className="mt-3">
                <PhotoGrid>
                  {g.images.map((i) => (
                    <PhotoTile
                      key={i.name}
                      label={t('device.show')}
                      onClick={() => setOpenImage({ gallery: g.name, name: i.name, imageId: i.imageId })}
                      thumb={<GalleryThumb id={i.imageId} className={tileThumb} />}
                      when={i.time ? relativeTime(i.time * 1000) : ''}
                      detail={i.name}
                    />
                  ))}
                </PhotoGrid>
              </div>
            </details>
          ))}
        </div>
        {hasDefault && (
          <button className="mt-2 text-xs font-semibold text-muted hover:text-ink" onClick={() => setShowDefault((v) => !v)}>
            {t(showDefault ? 'device.hide_default' : 'device.show_default')}
          </button>
        )}
      </div>
      <div>
        <h4 className="mb-2 font-bold">{t('device.playlists')}</h4>
        {playlists.data?.length ? (
          <div className="space-y-2">
            {playlists.data.map((p) => (
              <div key={p.name} className="flex items-center justify-between gap-2 rounded-2xl bg-surface-2 px-4 py-3">
                <span className="min-w-0 truncate font-semibold">
                  {p.name} <span className="text-sm font-normal text-muted">· {tn('device.items', p.list?.length ?? 0)}</span>
                </span>
                <Button size="sm" icon={<Play className="size-3.5" />} onClick={() => play.mutate({ playlist: p.name })}>
                  {t('device.play')}
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{t('device.no_playlists')}</p>
        )}
      </div>
      {openImage && (
        <Modal open onClose={() => setOpenImage(null)} title={openImage.name} wide="sm">
          <GalleryThumb
            id={openImage.imageId}
            large
            // Without a thumbnail a short tile is enough, and keeps the buttons in view on a phone.
            className={cx(
              'mx-auto w-full rounded-2xl',
              openImage.imageId == null ? 'aspect-[2/1]' : /_L\.\w+$/.test(openImage.name) ? 'aspect-[4/3]' : 'aspect-[3/4] max-w-xs',
            )}
          />
          <p className="mt-2 text-center text-xs text-muted">{t('device.in_gallery', { name: openImage.gallery })}</p>
          <div className="mt-5 flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              icon={<Send className="size-4" />}
              loading={play.isPending}
              onClick={() => play.mutate({ gallery: openImage.gallery, image: openImage.name }, { onSuccess: () => setOpenImage(null) })}
            >
              {t('device.show')}
            </Button>
            <Button
              variant="danger"
              aria-label={t('device.delete_image')}
              title={t('device.delete_image')}
              loading={delImage.isPending}
              onClick={async () =>
                (await confirm({ title: t('device.delete_image'), message: t('device.confirm_delete_image', { name: openImage.name }) })) &&
                delImage.mutate(openImage, { onSuccess: () => setOpenImage(null) })
              }
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/**
 * A picture in a Canvas gallery. The Canvas can't send its files back (and is mostly asleep),
 * so only pictures the server recognises as this hub's own (`imageId`) get a thumbnail; one put
 * there by another hub or app, or since deleted from the library, shows a plain tile.
 */
function GalleryThumb({ id, className, large }: { id: number | null; className?: string; large?: boolean }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  if (id != null && !failed) return <img src={thumbUrl(id)} alt="" loading="lazy" className={cx('object-cover', className)} onError={() => setFailed(true)} />;
  return (
    <div className={cx('flex flex-col items-center justify-center gap-2 bg-surface px-2 text-center text-muted', className)}>
      <ImageIcon className={large ? 'size-10' : 'size-6'} />
      {large && <p className="text-xs">{t('device.no_preview')}</p>}
    </div>
  );
}

/** Swatch colours for the frame colour picker (woods use their texture). */
const SWATCH: Record<string, string> = { black: '#1d1c1a', white: '#f3f1ec' };

/** Physical size and the look of the frame: only changes how the Hub draws it. */
function FrameLookSettings({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const [look, setLook] = useState(() => withDefaults(frame.appearance));
  const panel = usePanelSize(frame);
  const set = (p: Partial<FrameAppearance>) => setLook((l) => ({ ...l, ...p }));
  const save = useAction(
    () => api.patch(`/api/frames/${frame.id}`, { appearance: look, ...panel.payload }),
    { success: t('common.saved') },
  );
  const preview = { ...frame, ...panel.resolution, diagonal: panel.diagonal ?? frame.diagonal };

  return (
    <div className="border-t border-line pt-6">
      <h4 className="mb-1 font-bold">{t('canvasSettings.frame')}</h4>
      <p className="mb-4 text-xs text-muted">{t('canvasSettings.frame_hint')}</p>
      <div className="grid gap-6 sm:grid-cols-[1fr_200px]">
        <div className="space-y-4">
          <PanelSizeFields panel={panel} />
          <Toggle label={t('canvasSettings.frame_mat')} hint={t('canvasSettings.frame_mat_hint')} checked={look.mat} onChange={(mat) => set({ mat })} />
          <Field label={t('canvasSettings.frame_color')} group>
            <div className="flex flex-wrap gap-3">
              {FRAME_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={t(`canvasSettings.color_${c}`)}
                  aria-label={t(`canvasSettings.color_${c}`)}
                  aria-pressed={look.color === c}
                  onClick={() => set({ color: c })}
                  className={cx(
                    'size-9 rounded-full border border-line bg-cover shadow-soft transition',
                    look.color === c ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : 'hover:scale-105',
                  )}
                  style={SWATCH[c] ? { background: SWATCH[c] } : { backgroundImage: `url(/textures/${c}-h.webp)` }}
                />
              ))}
            </div>
          </Field>
          <Field label={t('canvasSettings.frame_style')} group>
            <Segmented fill value={look.style} onChange={(style) => set({ style })} options={FRAME_STYLES.map((s) => ({ value: s, label: t(`canvasSettings.style_${s}`) }))} />
          </Field>
        </div>
        <div className="space-y-2">
          <div className="mx-auto max-w-[200px] rounded-3xl bg-surface-2/60 p-6">
            <FrameMockup frame={preview} appearance={look} />
          </div>
          <p className="text-center text-xs text-muted">{formatCm(frameGeometry(preview, look))}</p>
        </div>
      </div>
      <Button className="mt-4" loading={save.isPending} onClick={() => save.mutate()}>
        {t('common.save')}
      </Button>
    </div>
  );
}

type LabelColour = 'black' | 'white' | 'auto';
const LABEL_COLOURS: LabelColour[] = ['black', 'white', 'auto'];
/** Same as DEFAULT_PILL in apps/server/src/imaging/pill.ts: keep them in sync. */
const LABEL_DEFAULT: LabelColour = 'black';

/** As resolvePill() in apps/server/src/imaging/pill.ts: an older "#rrggbb" counts as black or white. */
function savedLabelColour(bg: string | undefined): LabelColour {
  if (bg === 'black' || bg === 'white' || bg === 'auto') return bg;
  if (!bg || !/^#[0-9a-f]{6}$/i.test(bg)) return LABEL_DEFAULT;
  const n = parseInt(bg.slice(1), 16);
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255) < 0.18 ? 'black' : 'white';
}

/**
 * The veil as the hub draws it: clear at the top, 75% at the bottom, eased. `rgb` is "r, g, b".
 * Previews only; the hub sizes the band from the text.
 */
const veil = (rgb: string) =>
  `linear-gradient(to bottom, rgba(${rgb},0) 0%, rgba(${rgb},0.11) 25%, rgba(${rgb},0.375) 50%, rgba(${rgb},0.64) 75%, rgba(${rgb},0.75) 100%)`;

/** A dark photo and a bright one, with the veil each colour gives them (automatic as veilColours() picks it). */
const LABEL_SAMPLES = [
  { photo: 'linear-gradient(160deg, #3f6fa3 0%, #2b4a73 60%, #1c2f4a 100%)', veil: { black: '0, 0, 0', white: '255, 255, 255', auto: '22, 31, 48' } },
  { photo: 'linear-gradient(160deg, #9cc3e8 0%, #e6eef6 55%, #ffffff 100%)', veil: { black: '0, 0, 0', white: '255, 255, 255', auto: '236, 240, 245' } },
];
const sampleText = (colour: LabelColour, i: number) => (colour === 'white' || (colour === 'auto' && i === 1) ? '#1d1c1a' : '#ffffff');

/** Colour of the veil behind the labels drawn on this Canvas's pictures. */
function PillSettings({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const saved = savedLabelColour(frame.config.pill?.bg);
  const [colour, setColour] = useState<LabelColour>(saved);
  // Follow what is saved when it changes elsewhere (another tab, a refetch after saving).
  useEffect(() => setColour(saved), [saved]);
  const save = useAction(() => api.patch(`/api/frames/${frame.id}`, { config: { pill: colour === LABEL_DEFAULT ? null : { bg: colour } } }), {
    success: t('common.saved'),
  });

  return (
    <div className="border-t border-line pt-6">
      <h4 className="mb-1 font-bold">{t('canvasSettings.pill_title')}</h4>
      <p className="mb-4 text-xs text-muted">{t('canvasSettings.pill_hint')}</p>
      <div className="grid gap-6 sm:grid-cols-[1fr_220px]">
        <div className="space-y-2">
          <Segmented fill value={colour} onChange={setColour} options={LABEL_COLOURS.map((c) => ({ value: c, label: t(`canvasSettings.pill_${c}`) }))} />
          <p className="text-xs text-muted">{t(`canvasSettings.pill_${colour}_hint`)}</p>
        </div>
        {/* A dark photo and a bright one: automatic answers each differently. */}
        <div className="grid h-28 grid-cols-2 overflow-hidden rounded-2xl">
          {LABEL_SAMPLES.map((s, i) => (
            <div key={i} className="relative flex items-end" style={{ background: s.photo }}>
              <div className="absolute inset-x-0 bottom-0 h-3/5" style={{ background: veil(s.veil[colour]) }} />
              <span className="relative px-2.5 pb-2 text-xs font-semibold whitespace-nowrap" style={{ color: sampleText(colour, i) }}>
                {t('canvasSettings.pill_sample')}
              </span>
            </div>
          ))}
        </div>
      </div>
      <Button className="mt-4" loading={save.isPending} onClick={() => save.mutate()}>
        {t('common.save')}
      </Button>
    </div>
  );
}

/** Where this Canvas is, when it is not where the hub is (weather, home country in captions). */
function CanvasLocationSettings({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const settings = useSettings();
  const own = frame.config.location ?? null;
  // Off while choosing: the picker shows until a place is picked, then it is saved.
  const [custom, setCustom] = useState(!!own);
  useEffect(() => setCustom(!!own), [own]);
  const save = useAction((location: Place | null) => api.patch(`/api/frames/${frame.id}`, { config: { location } }), { success: t('common.saved') });
  const hub = settings.data?.location;
  return (
    <div className="border-t border-line pt-6">
      <h4 className="mb-1 font-bold">{t('canvasSettings.location_title')}</h4>
      <p className="mb-4 text-xs text-muted">{t('canvasSettings.location_hint')}</p>
      <div className="mb-4">
        <Toggle
          label={t('canvasSettings.location_same_as_hub')}
          hint={hub ? t('canvasSettings.location_hub', { place: hub.name }) : t('canvasSettings.location_hub_none')}
          checked={!custom}
          onChange={(same) => {
            setCustom(!same);
            if (same && own) save.mutate(null);
          }}
        />
      </div>
      {custom && <LocationPicker value={own} onChange={(p) => (p ? save.mutate(p) : (setCustom(false), save.mutate(null)))} saving={save.isPending} />}
    </div>
  );
}

function BluetoothSettings({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const ble = useBleStatus();
  const [mac, setMac] = useState(frame.bleMac ?? '');
  const [autoWake, setAutoWake] = useState(frame.bleAutoWake);
  const save = useAction(() => api.patch(`/api/frames/${frame.id}`, { bleMac: mac.trim() || null, bleAutoWake: autoWake }), {
    success: t('common.saved'),
  });
  const phone = phoneWakeSupport();
  const hub = ble.data;
  // The MAC and auto-wake only matter when the hub itself can wake the Canvas.
  const off = hub ? !hub.available : false;

  return (
    <div className="border-t border-line pt-6">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="font-bold">Bluetooth</h4>
        {hub && <Pill tone={hub.available ? 'ok' : 'warn'}>{t(hub.available ? 'ble.hub_available' : 'ble.hub_unavailable')}</Pill>}
      </div>
      <p className="text-xs text-muted">
        {hub ? (hub.available ? t('ble.hub_ok', { adapter: hub.adapter }) : t(`ble.hub_${hub.reason}` as MsgKey)) : '…'}{' '}
        <a className="font-semibold text-accent" href={DOCS_URL + 'guide/bluetooth'} target="_blank" rel="noreferrer">
          {t('ble.docs_link')}
        </a>
      </p>
      <p className="mb-4 mt-1 text-xs text-muted">{t(`ble.phone_${phone}` as MsgKey)}</p>
      <fieldset disabled={off} className={cx('min-w-0', off && 'opacity-50')}>
        <div className="max-w-xs">
          <Field label={t('ble.mac')} hint={t('ble.mac_hint')}>
            <input className={inputClass} placeholder="AA:BB:CC:DD:EE:FF" value={mac} onChange={(e) => setMac(e.target.value)} />
          </Field>
        </div>
        <div className="mt-4 max-w-xl">
          <Toggle label={t('ble.auto_wake')} hint={t('ble.auto_wake_hint')} checked={autoWake} onChange={setAutoWake} />
        </div>
        <Button className="mt-4" loading={save.isPending} onClick={() => save.mutate()}>
          {t('common.save')}
        </Button>
      </fieldset>
    </div>
  );
}

/** The Canvas's name as the page title: click it to rename in place (admins, like its Settings tab). */
function CanvasName({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const rename = useAction((name: string) => api.patch(`/api/frames/${frame.id}`, { name }), { success: t('common.saved') });
  return <EditableTitle value={frame.name} saving={rename.isPending ? rename.variables : undefined} onSave={(name) => rename.mutate(name)} />;
}

function SettingsTab({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const confirm = useConfirm();
  const nav = useNavigate();
  const info = frame.lastInfo ?? {};
  const [name, setName] = useState(frame.name);
  // Follow the name when it is changed from the page title.
  useEffect(() => setName(frame.name), [frame.name]);
  const [host, setHost] = useState(frame.host);
  const caps = frame.capabilities;
  const [orientation, setOrientation] = useState(frame.orientation);
  const [rotate, setRotate] = useState(String(frame.rotate) as '90' | '270');
  const [sleep, setSleep] = useState(Number(info.sleep_duration ?? 0) / 60 || '');
  const [idle, setIdle] = useState(Number(info.max_idle ?? 0) || '');

  const save = useAction(() => api.patch(`/api/frames/${frame.id}`, { name, host, orientation, rotate: Number(rotate) }), {
    success: t('common.saved'),
  });
  const saveDevice = useAction(
    () =>
      api.post(`/api/frames/${frame.id}/device-settings`, {
        name,
        ...(sleep ? { sleep_duration: Number(sleep) * 60 } : {}),
        ...(idle ? { max_idle: Number(idle) } : {}),
      }),
    { success: t('canvasSettings.sent') },
  );
  const remove = useAction(() => api.del(`/api/frames/${frame.id}`), { success: t('canvasSettings.deleted') });

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('common.name')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {frame.kind === 'bloomin8' && (
          <Field label={t('canvasSettings.host')}>
            <input className={inputClass} value={host} onChange={(e) => setHost(e.target.value)} />
          </Field>
        )}
        <OrientationField value={orientation} onChange={setOrientation} />
        {orientation === 'landscape' && frame.kind === 'bloomin8' && (
          <Field label={t('canvasSettings.rotation')} group>
            <Segmented
              fill
              value={rotate}
              onChange={setRotate}
              options={[
                { value: '90', label: '90°' },
                { value: '270', label: '270°' },
              ]}
            />
          </Field>
        )}
      </div>
      <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
        {t('common.save')}
      </Button>

      <CanvasLocationSettings frame={frame} />

      {caps.deviceSettings && (
      <div className="border-t border-line pt-6">
        <h4 className="mb-3 font-bold">{t('canvasSettings.device')}</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('canvasSettings.sleep')} hint={t('canvasSettings.sleep_hint')}>
            <input type="number" className={inputClass} value={sleep} onChange={(e) => setSleep(Number(e.target.value))} />
          </Field>
          <Field label={t('canvasSettings.idle')} hint={t('canvasSettings.idle_hint')}>
            <input type="number" className={inputClass} value={idle} onChange={(e) => setIdle(Number(e.target.value))} />
          </Field>
        </div>
        <Button className="mt-4" loading={saveDevice.isPending} onClick={() => saveDevice.mutate()}>
          {t('canvasSettings.send')}
        </Button>
      </div>
      )}

      {/* Starts over when the screen reports a new size (a virtual screen paired), not on every refetch. */}
      <FrameLookSettings key={`${frame.diagonal}-${frame.width}x${frame.height}`} frame={frame} />

      <PillSettings frame={frame} />

      {caps.bleWake && <BluetoothSettings frame={frame} />}

      <div className="border-t border-line pt-6">
        <Button
          variant="danger"
          icon={<Trash2 className="size-4" />}
          loading={remove.isPending}
          onClick={async () =>
            (await confirm({ title: t('canvasSettings.delete'), message: t('canvasSettings.confirm_delete', { name: frame.name }) })) &&
            remove.mutate(undefined, { onSuccess: () => nav('/') })
          }
        >
          {t('canvasSettings.delete')}
        </Button>
      </div>
    </div>
  );
}

export function FrameDetail() {
  const { t } = useI18n();
  const confirm = useConfirm();
  const id = Number(useParams().id);
  const frame = useFrame(id);
  const admin = useIsAdmin();
  const [params] = useSearchParams();
  // First the coming changes; a Canvas with no schedule yet opens on Programación, to make one.
  const [tab, setTab] = useState<Tab | null>(TABS.includes(params.get('tab') as Tab) ? (params.get('tab') as Tab) : null);
  const action = useAction(
    (a: string) => api.post<{ ok: boolean; queued?: boolean; playlist?: string }>(`/api/frames/${id}/actions/${a}`).then((r) => ({ ...r, a })),
    {
      success: (r) => {
        const name = r.playlist ?? '';
        if (r.a === 'next') return r.playlist ? t(r.queued ? 'detail.next_queued' : 'detail.next_done', { name }) : t('detail.next_gallery');
        if (r.a === 'clear') return t(r.queued ? 'detail.clear_queued' : 'detail.clear_done');
        if (r.a === 'reboot') return t('detail.reboot_done');
        return t('common.done');
      },
    },
  );
  const refresh = useAction(() => api.post(`/api/frames/${id}/refresh`), {});
  const ble = useBleStatus();
  const settings = useSettings();
  const wake = useAction(() => api.post(`/api/frames/${id}/actions/wake`), { success: t('detail.woken') });
  const [phoneWakeOpen, setPhoneWakeOpen] = useState(false);
  const [pausing, setPausing] = useState(false);

  if (!frame.data) return <Spinner />;
  const f = frame.data;
  const current: Tab = tab ?? (f.assignments.length ? 'timeline' : 'schedule');
  const info = f.lastInfo ?? {};
  const ssid = (info.sta_ssid as string | undefined) || undefined;
  const ip = f.kind === 'bloomin8' ? f.host : (info.sta_ip as string | undefined);
  // How this Canvas can be woken from here: the hub's Bluetooth first (no device picker), else this phone's.
  const caps = f.capabilities;
  const wakeVia = !caps.bleWake
    ? null
    : f.bleMac && ble.data?.available
      ? 'hub'
      : phoneWakeSupport() === 'ok'
        ? 'phone'
        : null;
  const waking = wake.isPending;
  // How it wakes up, as far as this hub can tell: pull frames ask on their own; a BLOOMIN8 in push
  // mode is woken over Bluetooth (the hub's, else this phone's) or only by its button.
  const wakeLabel = ((): [MsgKey, MsgKey] => {
    if (f.wakeModel === 'notify') return ['wake.always_on', 'wake.always_on_sub'];
    if (f.wakeModel === 'cloud') return ['wake.cloud', 'wake.cloud_sub'];
    if (f.mode === 'pull' || f.wakeModel === 'scheduled-pull') return ['wake.scheduled', 'wake.scheduled_sub'];
    if (wakeVia === 'hub') return ['wake.bluetooth', f.bleAutoWake ? 'wake.automatic' : 'wake.manual'];
    if (wakeVia === 'phone') return ['wake.phone', 'wake.manual'];
    return ['wake.button', 'wake.button_sub'];
  })();
  // What is waiting to be delivered, and whether it goes out now or on the next wake.
  const queued: MsgKey | null = f.pendingImageId ? 'detail.pending_photo' : !f.welcomeShown ? 'detail.pending_welcome' : null;
  const instant = f.wakeModel === 'notify' || (f.mode === 'push' && wakeVia === 'hub' && f.bleAutoWake);

  return (
    <div>
      <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> {t('nav.canvas')}
      </Link>
      <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
        <div className="space-y-5">
          <div className="rounded-[32px] bg-surface-2/60 px-10 py-10">
            <FrameMockup frame={f} className="mx-auto max-w-[240px]" />
            <p className="mt-4 text-center text-xs text-muted">
              {f.diagonal ? `${f.diagonal}″ · ` : ''}
              {formatCm(frameGeometry(f, withDefaults(f.appearance)))}
            </p>
          </div>
          {/* One row of equal tiles, so every language fits. Wake and Sleep share a slot. */}
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            <Button size="sm" className={actionTile} icon={<SkipForward className="size-4" />} onClick={() => action.mutate('next')}>
              {t('detail.next')}
            </Button>
            <Button size="sm" className={actionTile} icon={<Eraser className="size-4" />} title={t('detail.clear_hint')} onClick={() => action.mutate('clear')}>
              {t('detail.clear')}
            </Button>
            {/* Same slot: Sleep while awake, Wake while asleep (if it can be woken from here). */}
            {wakeVia && (!f.online || waking) ? (
              <Button
                size="sm"
                className={actionTile}
                icon={wakeVia === 'hub' ? <Bluetooth className="size-4" /> : <Smartphone className="size-4" />}
                title={t(wakeVia === 'hub' ? 'detail.wake_hint' : 'detail.wake_phone_hint')}
                loading={waking}
                onClick={() => (wakeVia === 'hub' ? wake.mutate(undefined) : setPhoneWakeOpen(true))}
              >
                {t('detail.wake')}
              </Button>
            ) : (
              f.online &&
              caps.sleep && (
                <Button size="sm" className={actionTile} icon={<Moon className="size-4" />} onClick={() => action.mutate('sleep')}>
                  {t('detail.sleep')}
                </Button>
              )
            )}
            {caps.reboot && (
              <Button size="sm" className={actionTile} icon={<RotateCcw className="size-4" />} onClick={async () => (await confirm({ title: t('detail.reboot'), message: t('detail.confirm_reboot'), danger: false })) && action.mutate('reboot')}>
                {t('detail.reboot')}
              </Button>
            )}
          </div>
          {wakeVia === 'phone' && <PhoneWakeSheet frame={f} open={phoneWakeOpen} onClose={() => setPhoneWakeOpen(false)} />}
        </div>

        <div className="min-w-0 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-[28px] font-bold tracking-tight [overflow-wrap:anywhere]">{admin ? <CanvasName frame={f} /> : f.name}</h1>
              <div className="mt-1 flex items-center gap-3">
                <KindPill kind={f.kind} />
                <FrameStatus frame={f} />
                <Battery value={f.battery} threshold={settings.data?.batteryAlertThreshold} />
                {settings.data?.batteryAlerts && f.battery != null && f.battery <= (settings.data.batteryAlertThreshold ?? 20) && f.batteryLowSince != null && <span className="text-xs font-semibold text-accent">{t('battery.low', { level: f.battery })}</span>}
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {f.assignments.some((a) => a.enabled) && !isPaused(f) && (
                <Button size="sm" variant="ghost" icon={<Pause className="size-4" />} title={t('pause.action_hint')} onClick={() => setPausing(true)}>
                  {t('pause.action')}
                </Button>
              )}
              <Button size="sm" variant="ghost" icon={<Download className="size-4" />} title={t('detail.download_log_hint')} onClick={() => (window.location.href = `/api/frames/${id}/log`)}>
                {t('detail.download_log')}
              </Button>
              <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" />} loading={refresh.isPending} onClick={() => refresh.mutate()}>
                {t('detail.refresh')}
              </Button>
            </div>
          </div>

          <PausedBanner frame={f} />
          {pausing && <PauseDialog target={{ frame: f }} open onClose={() => setPausing(false)} />}

          {/* The same eight fields for every kind of frame (two rows); what a frame doesn't report shows "—". */}
          <Card className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            <Info label={t('detail.resolution')} value={`${f.width}×${f.height}`} />
            {/* Frames that don't report a model (DIY) show their kind, as on their chip. */}
            <Info
              label={t('detail.model')}
              value={<TwoLines main={f.model || t(`kind_short.${f.kind}` as MsgKey)} sub={f.firmware && `${t('detail.firmware')} ${f.firmware}`} />}
            />
            <Info label={t('detail.last_seen')} value={relativeTime(f.lastSeen)} />
            <Info label={t('detail.next_change')} value={<NextChange frame={f} />} />
            {/* A BLOOMIN8 is reached at its host; DIY frames report their network (Open Frame `ssid`, `ip`). */}
            <Info label="Wi-Fi" value={ssid || ip ? <TwoLines main={ssid || '—'} sub={ip} /> : undefined} />
            <Info label={t('detail.wake_model')} value={<TwoLines main={t(wakeLabel[0])} sub={t(wakeLabel[1])} />} />
            <Info label={t('detail.free')} value={info.free_size ? <FreeSpace free={Number(info.free_size)} total={Number(info.total_size)} /> : undefined} />
            <Info
              label={t('detail.pending')}
              value={queued ? <TwoLines main={t(queued)} sub={t(instant ? 'detail.delivery_now' : 'detail.delivery_on_wake')} /> : t('detail.pending_none')}
            />
          </Card>

          <Segmented
            value={current}
            onChange={setTab}
            className="max-w-full overflow-x-auto scrollbar-none"
            options={[
              { value: 'timeline', label: t('plan.upcoming') },
              { value: 'schedule', label: t('nav.schedule') },
              ...(admin && caps.pullToggle ? [{ value: 'mode' as const, label: t('detail.tab_mode') }] : []),
              ...(admin && f.kind !== 'bloomin8' ? [{ value: 'connection' as const, label: t('detail.tab_connection') }] : []),
              { value: 'history', label: t('detail.tab_history') },
              ...(settings.data?.statsEnabled ? [{ value: 'stats' as const, label: t('detail.tab_stats') }] : []),
              ...(caps.galleries ? [{ value: 'device' as const, label: t('detail.tab_device') }] : []),
              ...(admin ? [{ value: 'settings' as const, label: t('nav.settings') }] : []),
            ]}
          />
          <Card className="p-6">
            {current === 'timeline' && <Timeline frames={[f]} compact />}
            {current === 'schedule' && <PlansTab frame={f} />}
            {current === 'mode' && admin && caps.pullToggle && <ModeTab frame={f} />}
            {current === 'connection' && admin && <ConnectionTab frame={f} />}
            {current === 'history' && <HistoryTab frame={f} />}
            {current === 'stats' && settings.data?.statsEnabled && <StatsTab frame={f} />}
            {current === 'device' && caps.galleries && <DeviceTab frame={f} />}
            {current === 'settings' && admin && <SettingsTab frame={f} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
