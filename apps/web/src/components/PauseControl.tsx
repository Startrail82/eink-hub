import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { api, type Assignment, type Frame } from '../lib/api';
import { dateTime, relativeTime } from '../lib/format';
import { useAction } from '../lib/hooks';
import { useI18n, type MsgKey } from '../i18n';
import { Button, Field, Modal, Pill, cx, inputClass } from './ui';

/**
 * Pausing (#91) lives on the schedules: a schedule is paused until a set time (it resumes by
 * itself) or with no end (kept aside until resumed by hand). Pausing a Canvas pauses its running
 * schedules until a set time, so a schedule looks the same however it was paused. A Canvas
 * counts as paused while none of its schedules runs and one waits for a set time: the hub sends
 * that time as `pausedUntil`.
 */

export const isPaused = (f: Pick<Frame, 'pausedUntil'>, now = Date.now()) => f.pausedUntil != null && f.pausedUntil > now;

const HOUR = 3600_000;
const CHOICES: { value: string; label: MsgKey; ms?: number }[] = [
  { value: 'h2', label: 'pause.h2', ms: 2 * HOUR },
  { value: 'd1', label: 'pause.d1', ms: 24 * HOUR },
  { value: 'd3', label: 'pause.d3', ms: 3 * 24 * HOUR },
  { value: 'w1', label: 'pause.w1', ms: 7 * 24 * HOUR },
  { value: 'custom', label: 'pause.custom' },
];
const FOREVER: { value: string; label: MsgKey; ms?: number } = { value: 'forever', label: 'pause.forever' };

const pad = (n: number) => String(n).padStart(2, '0');
/** The value of a datetime-local input, in local time. */
const localInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** What a pause dialog pauses. */
export type PauseTarget = { frame: Frame } | { allFrames: true } | { plan: Assignment; name: string } | { allPlans: true };

/**
 * Asks how long to pause, then pauses. Schedules can also be paused with no end (`forever`):
 * kept aside until resumed by hand. A Canvas is always paused for a while.
 */
export function PauseDialog({ target, open, onClose }: { target: PauseTarget; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const plans = 'plan' in target || 'allPlans' in target;
  const choices = plans ? [...CHOICES, FOREVER] : CHOICES;
  const [choice, setChoice] = useState('d1');
  const [custom, setCustom] = useState(() => localInput(Date.now() + 24 * HOUR));
  const picked = choices.find((c) => c.value === choice)!;
  const forever = choice === 'forever';
  const until = forever ? null : picked.ms ? Date.now() + picked.ms : new Date(custom).getTime();
  const valid = until === null || (Number.isFinite(until) && until > Date.now() && until <= Date.now() + 366 * 24 * HOUR);
  const save = useAction(
    () =>
      'frame' in target
        ? api.put(`/api/frames/${target.frame.id}/pause`, { until })
        : 'allFrames' in target
          ? api.put('/api/frames/pause', { until })
          : 'plan' in target
            ? api.patch(`/api/assignments/${target.plan.id}`, { enabled: false, until })
            : api.post('/api/assignments/pause-all', { until }),
    {
      success:
        'frame' in target
          ? t('pause.done', { date: dateTime(until) })
          : 'allFrames' in target
            ? t('pause.done_all', { date: dateTime(until) })
            : 'plan' in target
              ? t('plan.paused')
              : t('plan.paused_all'),
    },
  );
  const title =
    'frame' in target
      ? t('pause.title', { name: target.frame.name })
      : 'allFrames' in target
        ? t('pause.title_all')
        : 'plan' in target
          ? t('plan.pause_title', { name: target.name })
          : t('plan.pause_all_title');
  return (
    <Modal open={open} onClose={onClose} title={title} wide="sm">
      <div className="space-y-5">
        <p className="text-sm text-ink-2">{t(plans ? 'plan.pause_hint' : 'pause.hint')}</p>
        <Field label={t('pause.for')} group>
          <div className="flex w-full flex-wrap gap-1.5 rounded-[20px] border border-line/60 bg-surface-2 p-1">
            {choices.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-pressed={choice === c.value}
                onClick={() => setChoice(c.value)}
                className={cx(
                  'min-w-fit flex-1 rounded-full px-4 py-1.5 text-center text-[13px] font-semibold whitespace-nowrap transition',
                  choice === c.value ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink',
                )}
              >
                {t(c.label)}
              </button>
            ))}
          </div>
        </Field>
        {choice === 'custom' && (
          <Field label={t('pause.until_label')}>
            <input type="datetime-local" className={inputClass} value={custom} min={localInput(Date.now())} onChange={(e) => setCustom(e.target.value)} />
          </Field>
        )}
        <p className="text-sm font-medium text-ink-2">
          {!valid ? t('pause.invalid') : until === null ? t('pause.ends_forever') : t('pause.ends', { date: dateTime(until), when: relativeTime(until) })}
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={<Pause className="size-4" />} disabled={!valid} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>
            {t('pause.action')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** The toast after resuming Canvases: some schedules may stay paused because they would clash. */
const resumedMessage = (t: ReturnType<typeof useI18n>['t'], skipped: string[] | undefined) =>
  skipped?.length ? t('plan.resumed_skipped', { names: skipped.join(', ') }) : t('pause.resumed');

/** A Canvas is paused: until when, and a way to resume it now. */
export function PausedBanner({ frame }: { frame: Frame }) {
  const { t } = useI18n();
  const resume = useAction(() => api.del<{ skipped?: string[] }>(`/api/frames/${frame.id}/pause`), { success: (r) => resumedMessage(t, r?.skipped) });
  if (!isPaused(frame)) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
      <div className="flex min-w-0 items-start gap-2.5">
        <Pause className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t('pause.banner', { date: dateTime(frame.pausedUntil) })}</p>
          <p className="text-[13px] opacity-80">{t('pause.banner_hint', { when: relativeTime(frame.pausedUntil) })}</p>
        </div>
      </div>
      <Button size="sm" icon={<Play className="size-4" />} loading={resume.isPending} onClick={() => resume.mutate(undefined)}>
        {t('pause.resume')}
      </Button>
    </div>
  );
}

/** The chip on a paused Canvas's cards. */
export function PausedPill({ frame }: { frame: Pick<Frame, 'pausedUntil'> }) {
  const { t } = useI18n();
  if (!isPaused(frame)) return null;
  return (
    <Pill tone="warn">
      <Pause className="size-3" /> {t('pause.pill')}
    </Pill>
  );
}

/** The chip of a paused schedule, the same however it was paused. */
export function PlanPausedPill({ plan }: { plan: Pick<Assignment, 'enabled'> }) {
  const { t } = useI18n();
  if (plan.enabled) return null;
  return (
    <Pill tone="warn">
      <Pause className="size-3" /> {t('scheduleView.paused')}
    </Pill>
  );
}

/** How long a paused schedule stays paused: until a set time (it resumes by itself), or until resumed by hand. */
export function planPauseText(t: ReturnType<typeof useI18n>['t'], plan: Pick<Assignment, 'pausedUntil'>) {
  return plan.pausedUntil != null && plan.pausedUntil > Date.now() ? t('pause.banner', { date: dateTime(plan.pausedUntil) }) : t('plan.paused_forever');
}

/** Pausa todos / Reanudar todos, for the list of Canvases. */
export function PauseAllButtons({ frames }: { frames: Frame[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const resume = useAction(() => api.del<{ skipped?: string[] }>('/api/frames/pause'), { success: (r) => resumedMessage(t, r?.skipped) });
  if (!frames.length) return null;
  const anyPaused = frames.some((f) => isPaused(f));
  const anyRunning = frames.some((f) => f.assignments.some((a) => a.enabled));
  return (
    <>
      {anyPaused && (
        <Button icon={<Play className="size-4" />} loading={resume.isPending} onClick={() => resume.mutate(undefined)}>
          {t('pause.resume_all')}
        </Button>
      )}
      {anyRunning && (
        <Button icon={<Pause className="size-4" />} onClick={() => setOpen(true)}>
          {t('pause.action_all')}
        </Button>
      )}
      {open && <PauseDialog target={{ allFrames: true }} open onClose={() => setOpen(false)} />}
    </>
  );
}
