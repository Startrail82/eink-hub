import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type Collection, type Place } from '../lib/api';
import { useAction, useSettings } from '../lib/hooks';
import { useI18n } from '../i18n';
import { LocationPicker } from './LocationPicker';
import { Button, Card, Field, Modal, Segmented, Spinner, Toggle, cx, inputClass } from './ui';

/** What a weather report shows and how it looks (the server's ReportLook, plus a place of its own). */
export interface WeatherReportConfig {
  details: boolean;
  hours: boolean;
  hoursStep: 1 | 2 | 3 | 6;
  days: 0 | 1 | 2 | 3;
  sun: boolean;
  colour: 'auto' | 'yellow' | 'blue' | 'green' | 'red' | 'black';
  unit: 'c' | 'f';
  location: Place | null;
}

export const REPORT_DEFAULTS: WeatherReportConfig = { details: true, hours: true, hoursStep: 3, days: 3, sun: true, colour: 'auto', unit: 'c', location: null };

/** What the colour buttons show; "auto" follows the weather. */
const SWATCH: Record<Exclude<WeatherReportConfig['colour'], 'auto'>, string> = {
  yellow: '#f2c744',
  blue: '#2f5fa8',
  green: '#3a7d44',
  red: '#c8452f',
  black: '#1d1c1a',
};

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

/**
 * The look of a weather report and a picture as it would look beside it. The place of a report that
 * exists (`collectionId`) is that of its Canvas; a new one shows the hub's.
 */
function ReportFields({ cfg, setCfg, collectionId, active }: { cfg: WeatherReportConfig; setCfg: (f: (c: WeatherReportConfig) => WeatherReportConfig) => void; collectionId?: number; active: boolean }) {
  const { t } = useI18n();
  const settings = useSettings();
  // Off while choosing: the picker shows until a place is picked. Starts from the settings it is given: the form is made after they are known.
  const [custom, setCustom] = useState(!!cfg.location);
  const set = <K extends keyof WeatherReportConfig>(k: K, v: WeatherReportConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));

  const shown = useDebounced(cfg, 400);
  const preview = useQuery({
    queryKey: ['report-preview', collectionId ?? null, shown],
    enabled: active,
    // A blob URL per picture; the browser frees it with the page.
    queryFn: async () => URL.createObjectURL(await api.post<Blob>('/api/weather/report-preview', { config: shown, collectionId })),
    retry: false,
    staleTime: Infinity,
    placeholderData: (prev) => prev,
  });
  const hub = settings.data?.location;

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-4">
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
        <Field label={t('weather.cfg_colour')} group>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => set('colour', 'auto')}
              className={cx('rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition', cfg.colour === 'auto' ? 'border-ink bg-surface text-ink shadow-soft' : 'border-line text-muted hover:text-ink')}
            >
              {t('weather.colour_auto')}
            </button>
            {(Object.keys(SWATCH) as (keyof typeof SWATCH)[]).map((c) => (
              <button
                key={c}
                type="button"
                title={t(`weather.colour_${c}`)}
                aria-label={t(`weather.colour_${c}`)}
                aria-pressed={cfg.colour === c}
                onClick={() => set('colour', c)}
                className={cx('size-9 rounded-full border-2 border-paper transition', cfg.colour === c ? 'ring-2 ring-ink' : 'ring-1 ring-line hover:ring-ink/40')}
                style={{ background: SWATCH[c] }}
              />
            ))}
          </div>
        </Field>
        <Field label={t('weather.cfg_unit')} group>
          <Segmented fill value={cfg.unit} onChange={(v) => set('unit', v)} options={[{ value: 'c', label: '\u00b0C' }, { value: 'f', label: '\u00b0F' }]} />
        </Field>
        <div>
          <Toggle
            label={t('weather.cfg_location_auto')}
            hint={hub ? hub.name : undefined}
            checked={!custom}
            onChange={(auto) => {
              setCustom(!auto);
              if (auto) set('location', null);
            }}
          />
          {custom && (
            <div className="mt-3">
              <LocationPicker value={cfg.location} onChange={(p) => set('location', p)} />
            </div>
          )}
        </div>
      </div>
      <div className="md:sticky md:top-0 md:self-start">
        <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-2xl bg-surface-2">
          {preview.data ? (
            <img src={preview.data} alt={t('weather.report_edit')} className={cx('max-h-[70vh] w-full object-contain transition', preview.isFetching && 'opacity-60')} />
          ) : preview.isError ? (
            <p className="p-4 text-center text-sm text-muted">{(preview.error as Error).message}</p>
          ) : (
            <Spinner />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The settings of a weather report: a new one when `collection` is not given (starting from what
 * Settings > Photo sources says), else that collection's own. `active` restarts the form: it keeps what
 * you changed while open, whatever refetches of the collection happen meanwhile.
 */
export function WeatherReportForm({ active = true, collection, onSaved }: { active?: boolean; collection?: Collection; onSaved: (c: Collection) => void }) {
  const defaults = useQuery({ queryKey: ['settings', 'weather-report'], queryFn: () => api.get<WeatherReportConfig>('/api/settings/weather-report'), enabled: active && !collection });
  // A new start each time it opens.
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (active) setRound((r) => r + 1);
  }, [active]);
  if (!collection && defaults.isLoading) return <Spinner />;
  const start = collection ? readConfig(collection) : { ...REPORT_DEFAULTS, ...defaults.data };
  return <ReportFormBody key={`${collection?.id ?? 'new'}-${round}`} active={active} collection={collection} start={start} onSaved={onSaved} />;
}

function ReportFormBody({ active, collection, start, onSaved }: { active: boolean; collection?: Collection; start: WeatherReportConfig; onSaved: (c: Collection) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(collection?.name ?? '');
  const [cfg, setCfg] = useState<WeatherReportConfig>(start);
  const save = useAction(
    () =>
      collection
        ? api.patch<Collection>(`/api/collections/${collection.id}`, { name: name.trim(), config: cfg })
        : api.post<Collection>('/api/collections', { name: name.trim(), type: 'weather', config: cfg }),
    { success: t(collection ? 'common.saved' : 'library.created'), invalidate: [['collections']] },
  );

  return (
    <>
      <div className="mb-5">
        <Field label={t('common.name')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('weather.report_title')} />
        </Field>
      </div>
      <ReportFields cfg={cfg} setCfg={setCfg} collectionId={collection?.id} active={active} />
      <Button variant="primary" className="mt-5 w-full" disabled={!name.trim()} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onSaved })}>
        {collection ? t('common.save') : t('common.create')}
      </Button>
    </>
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

/** Settings > Photo sources > Weather report: what a new weather report starts with. */
export function WeatherReportSettings() {
  const { t } = useI18n();
  const saved = useQuery({ queryKey: ['settings', 'weather-report'], queryFn: () => api.get<WeatherReportConfig>('/api/settings/weather-report') });
  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold">{t('weather.report_title')}</h2>
      <p className="mt-1 mb-5 text-sm text-muted">{t('weather.report_settings_hint')}</p>
      {saved.data ? <ReportDefaults start={{ ...REPORT_DEFAULTS, ...saved.data }} /> : <Spinner />}
    </Card>
  );
}

function ReportDefaults({ start }: { start: WeatherReportConfig }) {
  const { t } = useI18n();
  const [cfg, setCfg] = useState<WeatherReportConfig>(start);
  const save = useAction(() => api.put('/api/settings/weather-report', cfg), { success: t('common.saved'), invalidate: [['settings', 'weather-report']] });
  return (
    <>
      <ReportFields cfg={cfg} setCfg={setCfg} active />
      <Button variant="primary" className="mt-5" loading={save.isPending} onClick={() => save.mutate()}>
        {t('common.save')}
      </Button>
    </>
  );
}
