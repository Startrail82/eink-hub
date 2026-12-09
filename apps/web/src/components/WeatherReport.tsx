import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type Collection, type Place } from '../lib/api';
import { useAction, useFrames, useSettings } from '../lib/hooks';
import { useI18n } from '../i18n';
import { FrameMockup } from './FrameMockup';
import { LocationPicker } from './LocationPicker';
import { Button, Field, Modal, Segmented, Spinner, Toggle, cx, inputClass } from './ui';

/** What a weather report shows and how it looks (the server's ReportLook, plus a place of its own). */
export interface WeatherReportConfig {
  details: boolean;
  hours: boolean;
  hoursStep: 1 | 2 | 3 | 6;
  days: 0 | 1 | 2 | 3;
  sun: boolean;
  /** `auto` follows the weather; else a `#rrggbb` of your own. */
  colour: string;
  /** The text on a colour of your own; `null`: black or white, whichever reads best. */
  text: string | null;
  location: Place | null;
  /** How many pictures the collection keeps; 0 keeps them all. */
  keep: number;
  /** Upright or on its side; `null` (made before this setting) takes the Canvas's. */
  orientation: 'portrait' | 'landscape' | null;
}

export const REPORT_DEFAULTS: WeatherReportConfig = { details: true, hours: true, hoursStep: 3, days: 3, sun: true, colour: 'auto', text: null, location: null, keep: 4, orientation: null };

/** Where a colour of your own starts when "By the weather" is turned off: the rain blue, with white text. */
const OWN_START = { colour: '#2f5fa8', text: '#ffffff' };

/** Black or white, whichever reads best on `hex` (the server picks the same when no text colour is set). */
function contrastOf(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const l = 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
  return l > 0.179 ? '#1d1c1a' : '#ffffff';
}

export function readConfig(c: Pick<Collection, 'config'>): WeatherReportConfig {
  return { ...REPORT_DEFAULTS, ...(c.config as Partial<WeatherReportConfig>) };
}

/** A copy of a value that follows it after `ms` of quiet, so the preview is not redrawn on every click. */
function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** One group of the form: a title, a line on what it is for, and its fields. */
function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div>
        <h4 className="font-bold">{title}</h4>
        <p className="mt-0.5 text-xs text-muted">{hint}</p>
      </div>
      {children}
    </section>
  );
}

const swatch = 'h-10 w-16 cursor-pointer rounded-xl border border-line bg-transparent p-1';

/**
 * The settings of a weather report beside a picture of how it looks, laid out like "Send to Canvas":
 * the fields on the left, the picture in a frame on the right with the main button under it.
 * The place of a report that exists (`collectionId`) is that of its Canvas; a new one shows the hub's.
 */
function ReportFields({
  cfg,
  setCfg,
  collectionId,
  active,
  top,
  bottom,
  action,
}: {
  cfg: WeatherReportConfig;
  setCfg: (f: (c: WeatherReportConfig) => WeatherReportConfig) => void;
  collectionId?: number;
  active: boolean;
  /** Fields before the report's own (its name). */
  top?: ReactNode;
  /** Fields after them, past a separator (how many pictures to keep). */
  bottom?: ReactNode;
  /** The main button, under the picture. */
  action: ReactNode;
}) {
  const { t } = useI18n();
  const settings = useSettings();
  // Off while choosing: the picker shows until a place is picked. Starts from the settings it is given: the form is made after they are known.
  const [custom, setCustom] = useState(!!cfg.location);
  const set = <K extends keyof WeatherReportConfig>(k: K, v: WeatherReportConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const own = cfg.colour !== 'auto';
  // Saved with the report, and the preview turns at once: it is not part of the settings that wait for a pause.
  const orientation = cfg.orientation ?? 'portrait';
  const look = useMemo(() => ({ ...cfg, orientation: null }), [cfg]);

  const shown = useDebounced(look, 400);
  const preview = useQuery({
    // Under 'weather', so changing the hub's place or unit draws it again.
    queryKey: ['weather', 'report-preview', collectionId ?? null, orientation, shown],
    enabled: active,
    // A blob URL per picture; the browser frees it with the page.
    queryFn: async () => URL.createObjectURL(await api.post<Blob>('/api/weather/report-preview', { config: shown, collectionId, orientation })),
    retry: false,
    staleTime: Infinity,
    placeholderData: (prev) => prev,
  });
  const hub = settings.data?.location;

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0 space-y-5">
        {top}
        <Section title={t('weather.sec_place')} hint={t('weather.sec_place_hint')}>
          <Toggle
            label={t('weather.cfg_location_auto')}
            hint={hub ? hub.name : undefined}
            checked={!custom}
            onChange={(auto) => {
              setCustom(!auto);
              if (auto) set('location', null);
            }}
          />
          {custom && <LocationPicker value={cfg.location} onChange={(p) => set('location', p)} />}
        </Section>

        <Section title={t('weather.sec_content')} hint={t('weather.sec_content_hint')}>
          <Toggle label={t('weather.cfg_details')} checked={cfg.details} onChange={(v) => set('details', v)} />
          <Toggle label={t('weather.cfg_hours')} checked={cfg.hours} onChange={(v) => set('hours', v)} />
          {cfg.hours && (
            <Field label={t('weather.cfg_hours_step')} group>
              <Segmented fill value={String(cfg.hoursStep)} onChange={(v) => set('hoursStep', Number(v) as WeatherReportConfig['hoursStep'])} options={['1', '2', '3', '6'].map((n) => ({ value: n, label: n }))} />
            </Field>
          )}
          <Field label={t('weather.cfg_days')} group>
            <Segmented fill value={String(cfg.days)} onChange={(v) => set('days', Number(v) as WeatherReportConfig['days'])} options={['0', '1', '2', '3'].map((n) => ({ value: n, label: n }))} />
          </Field>
          <Toggle label={t('weather.cfg_sun')} checked={cfg.sun} onChange={(v) => set('sun', v)} />
        </Section>

        <Section title={t('weather.sec_look')} hint={t('weather.sec_look_hint')}>
          <Toggle
            label={t('weather.colour_auto')}
            hint={t('weather.colour_auto_hint')}
            checked={!own}
            onChange={(auto) => setCfg((c) => (auto ? { ...c, colour: 'auto', text: null } : { ...c, ...OWN_START }))}
          />
          {own && (
            <div className="flex flex-wrap gap-6">
              <Field label={t('canvasSettings.pill_bg')}>
                <input type="color" className={swatch} value={cfg.colour} onChange={(e) => set('colour', e.target.value)} />
              </Field>
              <Field label={t('canvasSettings.pill_text')}>
                <input type="color" className={swatch} value={cfg.text ?? contrastOf(cfg.colour)} onChange={(e) => set('text', e.target.value)} />
              </Field>
            </div>
          )}
        </Section>
        {bottom && <div className="border-t border-line pt-5">{bottom}</div>}
      </div>

      <div className="flex min-w-0 flex-col gap-4 md:sticky md:top-0 md:self-start">
        <div className="relative mx-auto w-full max-w-[240px]">
          <FrameMockup frame={{ orientation, width: 1200, height: 1600, currentRender: null, currentImageId: null, kind: 'virtual' }} src={preview.data ?? null} />
          {(preview.isFetching || (!preview.data && !preview.isError)) && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Spinner className={preview.data ? 'text-white' : undefined} />
            </div>
          )}
        </div>
        {preview.isError ? (
          <p className="text-balance text-center text-xs text-warn">{(preview.error as Error).message}</p>
        ) : (
          <p className="text-balance text-center text-xs text-muted">{t('weather.preview_hint')}</p>
        )}
        <Segmented
          fill
          value={orientation}
          onChange={(v) => set('orientation', v)}
          options={[
            { value: 'portrait', label: t('canvasSettings.portrait') },
            { value: 'landscape', label: t('canvasSettings.landscape') },
          ]}
        />
        {action}
      </div>
    </div>
  );
}

/**
 * The settings of a weather report: a new one when `collection` is not given (starting from the
 * defaults), else that collection's own. `active` restarts the form: it keeps what
 * you changed while open, whatever refetches of the collection happen meanwhile.
 */
export function WeatherReportForm({ active = true, collection, onSaved }: { active?: boolean; collection?: Collection; onSaved: (c: Collection) => void }) {
  // A new start each time it opens.
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (active) setRound((r) => r + 1);
  }, [active]);
  const frames = useFrames();
  const saved = collection ? readConfig(collection) : REPORT_DEFAULTS;
  // Nothing chosen yet (new, or made before this setting existed): as the first Canvas showing it, else any Canvas, as AI collections do.
  const first = frames.data?.find((f) => f.assignment?.collectionId === collection?.id) ?? (collection ? undefined : frames.data?.[0]);
  const start = saved.orientation ? saved : { ...saved, orientation: first?.orientation ?? 'portrait' };
  if (!saved.orientation && frames.isLoading) return <Spinner />;
  return <ReportFormBody key={`${collection?.id ?? 'new'}-${round}`} active={active} collection={collection} start={start} onSaved={onSaved} />;
}

function ReportFormBody({ active, collection, start, onSaved }: { active: boolean; collection?: Collection; start: WeatherReportConfig; onSaved: (c: Collection) => void }) {
  const { t } = useI18n();
  // A new one starts with a name, as the NASA and Wikimedia pictures of the day do.
  const [name, setName] = useState(collection?.name ?? t('weather.report_title'));
  const [cfg, setCfg] = useState<WeatherReportConfig>(start);
  // Typed as text, so the field can be empty for a moment while you change it.
  const [keep, setKeep] = useState(String(start.keep));
  const keepN = Math.floor(Number(keep));
  const complete = !!name.trim() && keep.trim() !== '' && keepN >= 0;
  const save = useAction(
    () =>
      collection
        ? api.patch<Collection>(`/api/collections/${collection.id}`, { name: name.trim(), config: { ...cfg, keep: keepN } })
        : api.post<Collection>('/api/collections', { name: name.trim(), type: 'weather', config: { ...cfg, keep: keepN } }),
    { success: t(collection ? 'common.saved' : 'library.created'), invalidate: [['collections']] },
  );

  return (
    <ReportFields
      cfg={cfg}
      setCfg={setCfg}
      collectionId={collection?.id}
      active={active}
      top={
        <Field label={t('common.name')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('weather.report_title')} />
        </Field>
      }
      bottom={
        <Field label={t('common.keep')} hint={t('common.keep_hint')} hintFirst>
          <input className={inputClass} type="number" min={0} step={1} value={keep} onChange={(e) => setKeep(e.target.value)} />
        </Field>
      }
      action={
        <Button variant="primary" size="lg" className="min-w-0" disabled={!complete} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onSaved })}>
          <span className="truncate">{collection ? t('common.save') : t('common.create')}</span>
        </Button>
      }
    />
  );
}

/** Edit one weather report from its collection. */
export function WeatherReportDialog({ open, onClose, collection }: { open: boolean; onClose: () => void; collection: Collection }) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t('weather.report_edit')} wide>
      <WeatherReportForm active={open} collection={collection} onSaved={onClose} />
    </Modal>
  );
}
