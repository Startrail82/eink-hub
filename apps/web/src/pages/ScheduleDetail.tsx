import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Pause, Play } from 'lucide-react';
import { api, type Assignment, type Collection } from '../lib/api';
import { dateTime, describeSchedule, relativeTime } from '../lib/format';
import { useAction, useCollections, useFrames } from '../lib/hooks';
import { useI18n } from '../i18n';
import { AssignmentEditor } from '../components/AssignmentEditor';
import { EditableTitle } from '../components/EditableTitle';
import { FrameMockup } from '../components/FrameMockup';
import { PauseDialog, PlanPausedPill, planPauseText } from '../components/PauseControl';
import { isPending, nextChangeOf, planName } from '../components/PlanCard';
import { Timeline } from '../components/Timeline';
import { Button, Card, Empty, Segmented, Spinner } from '../components/ui';
import { Info, TwoLines } from './FrameDetail';

/**
 * One schedule on a page of its own, laid out like a Canvas: its Canvas on the left; on the right
 * what it shows and when, a Pause / Resume button, and two tabs: its coming changes and its settings.
 */
type Tab = 'timeline' | 'settings';

/**
 * The schedule's name as the page title: click it to rename in place. Emptied, it goes back to
 * being called after its collection.
 */
function ScheduleName({ plan, collection }: { plan: Assignment; collection: Collection | undefined }) {
  const { t } = useI18n();
  const rename = useAction((name: string) => api.patch<Assignment>(`/api/assignments/${plan.id}`, { name }), { success: t('common.saved') });
  return (
    <EditableTitle
      value={planName(plan, collection) || '—'}
      fallback={collection?.name ?? ''}
      saving={rename.isPending ? rename.variables : undefined}
      onSave={(name) => rename.mutate(name)}
    />
  );
}

export function ScheduleDetail() {
  const { t, tn } = useI18n();
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'settings' ? 'settings' : 'timeline');
  const [pausing, setPausing] = useState(false);
  const frames = useFrames();
  const collections = useCollections();
  const frame = frames.data?.find((f) => f.assignments.some((a) => a.id === id));
  const a = frame?.assignments.find((x) => x.id === id);
  const resume = useAction(() => api.patch(`/api/assignments/${id}`, { enabled: true }), { success: t('plan.resumed') });

  const back = (
    <Link to="/schedule" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
      <ArrowLeft className="size-4" /> {t('nav.schedule')}
    </Link>
  );
  if (frames.isLoading) return <Spinner />;
  if (!frame || !a)
    return (
      <div>
        {back}
        <Empty icon={<CalendarClock className="size-6" />} title={t('plan.not_found')} />
      </div>
    );

  const col = collections.data?.find((c) => c.id === a.collectionId);
  const next = nextChangeOf(frame, a);
  // Paused until a set time (by itself or through its Canvas, it reads the same) or until resumed by hand.
  const timed = !a.enabled && a.pausedUntil != null && a.pausedUntil > Date.now();
  const nextValue = !a.enabled ? (
    <TwoLines main={t('scheduleView.paused')} sub={timed ? t('pause.until', { date: dateTime(a.pausedUntil) }) : undefined} />
  ) : isPending(frame, a) ? (
    <TwoLines main={t('detail.pending')} sub={t(frame.mode === 'pull' ? 'detail.when_wakes' : 'detail.when_responds')} />
  ) : (
    <TwoLines main={relativeTime(next)} sub={dateTime(next)} />
  );

  return (
    <div>
      {back}
      <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
        <div className="space-y-3">
          <Link to={`/frames/${frame.id}`} className="group block rounded-[32px] bg-surface-2/60 px-10 py-10 transition hover:bg-surface-2">
            <FrameMockup frame={frame} className="mx-auto max-w-[240px] transition group-hover:-translate-y-1" />
            <p className="mt-4 text-center text-sm font-semibold text-ink-2">{frame.name}</p>
          </Link>
        </div>

        <div className="min-w-0 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-[28px] font-bold tracking-tight [overflow-wrap:anywhere]">
                <ScheduleName plan={a} collection={col} />
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <PlanPausedPill plan={a} />
                {col && (
                  <span className="text-sm text-muted">
                    {t(`collectionType.${col.type}`)} · {tn('common.photos', col.itemCount)}
                  </span>
                )}
              </div>
            </div>
            {/* Paused: Resume is in the notice below, as on a Canvas. */}
            {a.enabled && (
              <Button icon={<Pause className="size-4" />} onClick={() => setPausing(true)}>
                {t('scheduleView.pause')}
              </Button>
            )}
          </div>

          {pausing && <PauseDialog target={{ plan: a, name: planName(a, col) || frame.name }} open onClose={() => setPausing(false)} />}
          {!a.enabled && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
              <div className="flex min-w-0 items-start gap-2.5">
                <Pause className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{planPauseText(t, a)}</p>
                  <p className="text-[13px] opacity-80">{timed ? t('plan.paused_until_hint', { when: relativeTime(a.pausedUntil) }) : t('plan.paused_hint')}</p>
                </div>
              </div>
              <Button size="sm" icon={<Play className="size-4" />} loading={resume.isPending} onClick={() => resume.mutate(undefined)}>
                {t('scheduleView.resume')}
              </Button>
            </div>
          )}

          <Card className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            <Info label={t('nav.canvas')} value={<Link to={`/frames/${frame.id}`} className="hover:underline">{frame.name}</Link>} />
            <Info label={t('assign.collection')} value={col ? <Link to={`/collections?album=${col.id}`} className="hover:underline">{col.name}</Link> : undefined} />
            <Info
              label={t('plan.when')}
              value={
                <TwoLines
                  main={<span className="first-letter:uppercase">{describeSchedule(a.schedule, t, tn)}</span>}
                  sub={[t(`order.${a.orderMode}_lc`), a.activeFrom ? t('scheduleView.window', { from: a.activeFrom, to: a.activeTo ?? '' }) : null].filter(Boolean).join(' · ')}
                />
              }
            />
            <Info label={t('detail.next_change')} value={nextValue} />
          </Card>

          <Segmented
            value={tab}
            onChange={setTab}
            className="max-w-full overflow-x-auto scrollbar-none"
            options={[
              { value: 'timeline', label: t('plan.upcoming') },
              { value: 'settings', label: t('nav.settings') },
            ]}
          />
          <Card className="p-6">
            {tab === 'timeline' &&
              // Paused until a set time: the changes after it. Paused with no end: none to list.
              (a.enabled || timed ? <Timeline frames={[frame]} assignmentId={a.id} compact /> : <p className="text-sm text-muted">{t('plan.paused_hint')}</p>)}
            {tab === 'settings' && <AssignmentEditor key={a.id} frame={frame} assignment={a} onRemoved={() => navigate('/schedule')} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
