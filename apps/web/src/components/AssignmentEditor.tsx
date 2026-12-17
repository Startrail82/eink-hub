import { useEffect, useState } from 'react';
import { CalendarClock, History, Trash2 } from 'lucide-react';
import { api, type FitMode, type Assignment, type Frame, type LocationMode, type OrderMode, type SavedAssignment, type Schedule, type WeatherLabel } from '../lib/api';
import { useAction, useCollections } from '../lib/hooks';
import { SchedulePicker } from './SchedulePicker';
import { useI18n, type MsgKey } from '../i18n';
import { BgPicker } from './BgPicker';
import { Button, Chips, Field, Segmented, Toggle, cx, inputClass, useConfirm } from './ui';
import { Select } from './Select';
import { TimeField } from './TimeField';
import { panelKey, panelLabel } from '../lib/panels';
import { DEFAULT_WEATHER_LABEL, WeatherLabelOptions } from './WeatherLabelOptions';

/**
 * The label drawn on the photo: date, place (from Immich), weather, and the picture's own title
 * and text as chips, none = no label.
 * With the place on, "leave out the home country" shows under it; with the weather on, what
 * it shows and a preview of it for `frameId`.
 */
export function CaptionOptions({
  showDate,
  onShowDate,
  location,
  onLocation,
  hideHome,
  onHideHome,
  weather,
  onWeather,
  showText,
  onShowText,
  frameId,
  memories,
}: {
  showDate: boolean;
  onShowDate: (v: boolean) => void;
  location: LocationMode;
  onLocation: (m: LocationMode) => void;
  hideHome: boolean;
  onHideHome: (v: boolean) => void;
  weather: WeatherLabel | null;
  onWeather: (v: WeatherLabel | null) => void;
  showText: boolean;
  onShowText: (v: boolean) => void;
  /** The Canvas the label is for, for the weather preview. */
  frameId?: number;
  /** "On this day": the date reads "5 years ago today". */
  memories?: boolean;
}) {
  const { t } = useI18n();
  const place = location !== 'off';
  return (
    <Field label={t('assign.caption')} group>
      <p className="mb-2 text-xs text-muted">{t(memories ? 'assign.caption_hint_memories' : 'assign.caption_hint')}</p>
      <Chips
        // Four labels don't fit on one row in the dialogs: two by two.
        className="grid grid-cols-2"
        options={[
          { value: 'date', label: t('assign.caption_date'), on: showDate, onChange: onShowDate },
          { value: 'place', label: t('assign.caption_place'), on: place, onChange: (v) => onLocation(v ? 'city_country' : 'off') },
          { value: 'weather', label: t('assign.caption_weather'), on: !!weather, onChange: (v) => onWeather(v ? DEFAULT_WEATHER_LABEL : null) },
          { value: 'text', label: t('assign.caption_text'), on: showText, onChange: onShowText },
        ]}
      />
      {showText && <p className="mt-3 text-xs text-muted">{t('assign.caption_text_hint')}</p>}
      {place && (
        <div className="mt-3">
          <Toggle nested label={t('assign.hide_home_country')} hint={t('assign.hide_home_country_hint')} checked={hideHome} onChange={onHideHome} />
        </div>
      )}
      {weather && (
        <div className="mt-3">
          <WeatherLabelOptions value={weather} onChange={onWeather} frameId={frameId} />
        </div>
      )}
    </Field>
  );
}

const DEFAULT_SCHEDULE: Schedule = { kind: 'days', days: 1, at: '07:00' };

/**
 * Edits one schedule of a Canvas: pass `assignment` to change it, or only `frame` to add one.
 * To add one from the Schedule page, pass `choices` instead of `frame`: the Canvas is picked first.
 */
export function AssignmentEditor({
  frame: fixed,
  assignment,
  choices,
  onSaved,
  onRemoved,
}: {
  frame?: Frame;
  assignment?: Assignment;
  choices?: Frame[];
  onSaved?: (saved: SavedAssignment) => void;
  onRemoved?: () => void;
}) {
  const { t } = useI18n();
  const confirm = useConfirm();
  const collections = useCollections();
  const [frameId, setFrameId] = useState<number | ''>('');
  const frame = fixed ?? choices?.find((f) => f.id === frameId);
  const a = assignment;
  const [collectionId, setCollectionId] = useState<number | ''>(a?.collectionId ?? '');
  // Its own name (empty: called after its collection). Follows a rename from the page title.
  const [name, setName] = useState(a?.name ?? '');
  useEffect(() => setName(a?.name ?? ''), [a?.name]);
  const [orderMode, setOrderMode] = useState<OrderMode>(a?.orderMode ?? 'random');
  const [schedule, setSchedule] = useState<Schedule>(a?.schedule ?? DEFAULT_SCHEDULE);
  const [scheduleOk, setScheduleOk] = useState(true);
  const [windowOn, setWindowOn] = useState(!!a?.activeFrom);
  const [from, setFrom] = useState(a?.activeFrom ?? '08:00');
  const [to, setTo] = useState(a?.activeTo ?? '23:00');
  const [fit, setFit] = useState<FitMode>(a?.fit ?? 'cover');
  const [bg, setBg] = useState(a?.bg ?? '#ffffff');
  const [showDate, setShowDate] = useState(a?.showDate ?? false);
  const [showLocation, setShowLocation] = useState<LocationMode>(a?.showLocation ?? 'off');
  const [hideHome, setHideHome] = useState(a?.hideHomeCountry ?? false);
  const [weather, setWeather] = useState<WeatherLabel | null>(a?.showWeather ?? null);
  const [showText, setShowText] = useState(a?.showText ?? false);
  const [matchOrientation, setMatchOrientation] = useState(a?.matchOrientation ?? false);
  // Paused or resumed from the schedule's page, not here; a new one starts running.
  const enabled = a?.enabled ?? true;

  const collection = collections.data?.find((c) => c.id === collectionId);
  // "On this day" has a fixed timing: one random memory per day, changing at 00:00.
  const isMemories = collection?.type === 'immich_memories';
  const hourly = !isMemories && schedule.kind === 'interval';
  // A new schedule starts empty: everything else waits until a Canvas and a collection are picked.
  const ready = !!frame && !!collectionId;

  // An AI collection is drawn for one screen type and orientation: warn when this canvas differs.
  const aiPanel = collection?.type === 'ai' ? (collection.config.panel as string | undefined) : undefined;
  const aiOrientation = collection?.config.orientation === 'landscape' ? 'landscape' : 'portrait';
  const mismatch = !!frame && !!aiPanel && (panelKey(frame) !== aiPanel || frame.orientation !== aiOrientation);
  const describe = (panel: string, o: 'portrait' | 'landscape', d?: number | null) =>
    `${panelLabel(panel, d)}, ${t(o === 'portrait' ? 'canvasSettings.portrait' : 'canvasSettings.landscape').toLowerCase()}`;

  const pickCollection = (id: number) => {
    setCollectionId(id);
    if (collections.data?.find((c) => c.id === id)?.type === 'immich_memories') setShowDate(true);
  };

  const save = useAction(
    () => {
      const body = {
        collectionId,
        // Named on its page, once it exists; a new one is called after its collection.
        ...(a ? { name: name.trim() || null } : {}),
        orderMode,
        schedule,
        activeFrom: hourly && windowOn ? from : null,
        activeTo: hourly && windowOn ? to : null,
        fit,
        bg,
        showDate,
        showLocation,
        hideHomeCountry: hideHome,
        // All off shows nothing: saved as no weather.
        weather: weather && (weather.icon || weather.highLow || weather.rain) ? weather : null,
        showText,
        matchOrientation,
      };
      return a
        ? api.put<SavedAssignment>(`/api/assignments/${a.id}`, body)
        : api.post<SavedAssignment>(`/api/frames/${frame!.id}/assignments`, body);
    },
    { success: t('assign.saved'), invalidate: [['frames']] },
  );
  const remove = useAction(() => api.del(`/api/assignments/${a!.id}`), { success: t('assign.removed') });

  if (collections.data && collections.data.length === 0)
    return <p className="text-sm text-muted">{t('assign.no_collections')}</p>;

  return (
    <div className="@container min-w-0 space-y-5">
      {/* Two columns when the editor itself has room (page vs. popup vs. phone), one otherwise. */}
      <div className="grid gap-5 @xl:grid-cols-2 @xl:gap-x-8">
        <div className="min-w-0 space-y-5">
          {choices && (
            <Field label={t('nav.canvas')} group>
              <Select
                aria-label={t('nav.canvas')}
                value={frameId}
                onChange={setFrameId}
                placeholder={t('send.pick_canvas')}
                options={choices.map((f) => ({ value: f.id, label: f.name }))}
              />
            </Field>
          )}
          {a && (
            <Field label={t('common.name')} hint={t('assign.name_hint')}>
              <input className={inputClass} value={name} maxLength={120} placeholder={collection?.name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          <Field label={t('assign.collection')} group>
            <Select
              aria-label={t('assign.collection')}
              disabled={!frame}
              value={collectionId}
              onChange={pickCollection}
              placeholder={t('assign.pick_collection')}
              // "On this day" changes daily, so a photo count would be misleading.
              options={(collections.data ?? []).map((c) => ({ value: c.id, label: c.type === 'immich_memories' ? c.name : `${c.name} (${c.itemCount})` }))}
            />
          </Field>

          {mismatch && (
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-2">
              {t('ai.mismatch', { made: describe(aiPanel!, aiOrientation), frame: describe(panelKey(frame!), frame!.orientation, frame!.diagonal) })}
            </p>
          )}

          {isMemories ? (
            <div className="flex gap-3 rounded-2xl bg-surface-2 p-4 text-sm text-ink-2">
              <History className="mt-0.5 size-5 shrink-0 text-accent" />
              <p>{t('assign.memories_info')}</p>
            </div>
          ) : (
            <SchedulePicker
              value={schedule}
              onChange={setSchedule}
              activeFrom={hourly && windowOn ? from : null}
              activeTo={hourly && windowOn ? to : null}
              onValidity={setScheduleOk}
              disabled={!ready}
              compare={frame && collectionId !== '' ? { frameId: frame.id, assignmentId: a?.id, collectionId, enabled } : undefined}
            />
          )}
        </div>

        <fieldset disabled={!ready} className={cx('min-w-0 space-y-5', !ready && 'opacity-50')}>
          {!isMemories && collection?.showsNewest && (
            <Field label={t('assign.order')} group>
              <p className="flex gap-3 rounded-2xl bg-surface-2 p-4 text-sm text-ink-2">
                <CalendarClock className="mt-0.5 size-5 shrink-0 text-accent" />
                <span>{t('assign.newest_info')}</span>
              </p>
            </Field>
          )}
          {!isMemories && !collection?.showsNewest && (
            <Field label={t('assign.order')} hint={t(`order.${orderMode}_hint`)} group>
              <Segmented
                fill
                value={orderMode}
                onChange={setOrderMode}
                options={[
                  { value: 'random', label: t('order.random') },
                  { value: 'sequential', label: t('order.sequential') },
                  { value: 'newest', label: t('order.newest') },
                ]}
              />
            </Field>
          )}

          <Field label={t('assign.fit')} group>
            <p className="mb-2 text-xs text-muted">{t('assign.fit_hint')}</p>
            <Segmented
              fill
              value={fit}
              onChange={setFit}
              options={[
                { value: 'cover', label: t('fit.auto') },
                { value: 'contain', label: t('fit.contain') },
                { value: 'blur', label: t('fit.blur') },
              ]}
            />
            <p className="mt-2 text-sm text-muted">{t(`send.${fit === 'cover' ? 'auto' : fit}_hint` as MsgKey)}</p>
            {fit === 'contain' && (
              <div className="mt-3">
                <BgPicker value={bg} onChange={setBg} />
              </div>
            )}
            {/* Same heading style as the fields around it, not the bolder toggle style. */}
            <label className="mt-4 flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="mb-1.5 block text-[13px] font-semibold text-ink-2">{t('assign.match_orientation')}</span>
                <span className="block text-xs text-muted">{t('assign.match_orientation_hint')}</span>
              </span>
              <input type="checkbox" className="size-5 shrink-0 accent-[var(--ink)]" checked={matchOrientation} onChange={(e) => setMatchOrientation(e.target.checked)} />
            </label>
          </Field>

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
            memories={isMemories}
          />

          {hourly && (
            <div className="rounded-2xl bg-surface-2 p-4">
              <Toggle label={t('assign.window')} hint={t('assign.window_hint')} checked={windowOn} onChange={setWindowOn} />
              {windowOn && (
                <div className="mt-3 flex items-center gap-3">
                  <TimeField aria-label={t('assign.window')} value={from} onChange={setFrom} />
                  <span className="text-muted">→</span>
                  <TimeField aria-label={t('assign.window')} value={to} onChange={setTo} />
                </div>
              )}
            </div>
          )}
        </fieldset>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          loading={save.isPending}
          disabled={!ready || (!isMemories && !scheduleOk)}
          onClick={() => save.mutate(undefined, { onSuccess: (saved) => onSaved?.(saved) })}
        >
          {t('common.save')}
        </Button>
        {a && (
          <Button
            variant="danger"
            icon={<Trash2 className="size-4" />}
            loading={remove.isPending}
            onClick={async () =>
              (await confirm({ title: t('assign.remove'), message: t('assign.confirm_remove', { name: frame!.name }) })) &&
              remove.mutate(undefined, { onSuccess: () => onRemoved?.() })
            }
          >
            {t('assign.remove')}
          </Button>
        )}
      </div>
    </div>
  );
}
