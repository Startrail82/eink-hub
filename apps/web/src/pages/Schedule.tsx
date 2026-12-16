import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Pause, Play, Plus } from 'lucide-react';
import { api, type Assignment, type Frame } from '../lib/api';
import { useI18n } from '../i18n';
import { useAction, useFrames } from '../lib/hooks';
import { AssignmentEditor } from '../components/AssignmentEditor';
import { PlanCard, isPending, nextChangeOf } from '../components/PlanCard';
import { Timeline } from '../components/Timeline';
import { PauseDialog } from '../components/PauseControl';
import { Button, Empty, Modal, Segmented, SectionTitle, Spinner } from '../components/ui';

/** Pausar todas / Reanudar todas, as on the list of Canvases. */
function PauseAllPlans({ plans }: { plans: Plan[] }) {
  const { t } = useI18n();
  const [pausing, setPausing] = useState(false);
  const resume = useAction(() => api.post<{ resumed: number; skipped: string[] }>('/api/assignments/resume-all'), {
    success: (r) => (r.skipped.length ? t('plan.resumed_skipped', { names: r.skipped.join(', ') }) : t('plan.resumed_all')),
  });
  return (
    <>
      {plans.some((p) => !p.a.enabled) && (
        <Button icon={<Play className="size-4" />} loading={resume.isPending} onClick={() => resume.mutate(undefined)}>
          {t('plan.resume_all')}
        </Button>
      )}
      {plans.some((p) => p.a.enabled) && (
        <Button icon={<Pause className="size-4" />} onClick={() => setPausing(true)}>
          {t('plan.pause_all')}
        </Button>
      )}
      {pausing && <PauseDialog target={{ allPlans: true }} open onClose={() => setPausing(false)} />}
    </>
  );
}

type Plan = { frame: Frame; a: Assignment };
type View = 'plans' | 'week';

export function Schedule() {
  const { t } = useI18n();
  const frames = useFrames();
  const navigate = useNavigate();
  const [view, setView] = useState<View>('plans');
  // Creating one (the Canvas is picked in the editor); each existing one has its own page.
  const [creating, setCreating] = useState(false);

  if (frames.isLoading) return <Spinner />;
  // Every schedule of every Canvas gets a card, soonest change first (paused ones last).
  const plans: Plan[] = (frames.data ?? []).flatMap((frame) => frame.assignments.map((a) => ({ frame, a })));
  const sortKey = ({ frame, a }: Plan) => (!a.enabled ? Infinity : isPending(frame, a) ? 0 : nextChangeOf(frame, a)!);
  plans.sort((x, y) => sortKey(x) - sortKey(y));
  const active = plans.filter((p) => p.a.enabled);
  const paused = plans.filter((p) => !p.a.enabled);
  const scheduledFrames = (frames.data ?? []).filter((f) => f.assignments.some((a) => a.enabled));

  const create = (
    <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
      {t('scheduleView.create')}
    </Button>
  );
  const card = (p: Plan) => <PlanCard key={p.a.id} frame={p.frame} assignment={p.a} />;

  return (
    <>
      <SectionTitle
        title={t('nav.schedule')}
        subtitle={t('scheduleView.subtitle')}
        action={
          plans.length ? (
            <div className="flex flex-wrap gap-2">
              <PauseAllPlans plans={plans} />
              {create}
            </div>
          ) : undefined
        }
      />
      {!frames.data?.length ? (
        <Empty icon={<CalendarClock className="size-6" />} title={t('scheduleView.empty')}>
          {t('scheduleView.empty_hint')}
        </Empty>
      ) : !plans.length ? (
        <Empty icon={<CalendarClock className="size-6" />} title={t('scheduleView.none')}>
          <p>{t('scheduleView.none_hint')}</p>
          <div className="mt-4">{create}</div>
        </Empty>
      ) : (
        <div className="space-y-4">
          <Segmented
            fill
            value={view}
            onChange={setView}
            options={[
              { value: 'plans', label: t('scheduleView.tab_plans') },
              { value: 'week', label: t('scheduleView.tab_week') },
            ]}
          />
          {view === 'plans' ? (
            <>
              {active.map(card)}
              {paused.length > 0 && (
                <>
                  <h2 className="flex items-center gap-1.5 pt-4 text-[13px] font-semibold text-muted">
                    <Pause className="size-3.5" /> {t('scheduleView.paused_group')}
                  </h2>
                  {paused.map(card)}
                </>
              )}
            </>
          ) : scheduledFrames.length ? (
            // Every Canvas in one week, each change naming its Canvas.
            <Timeline frames={scheduledFrames} showFrame />
          ) : (
            <p className="text-sm text-muted">{t('week.none')}</p>
          )}
        </div>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title={t('scheduleView.create')}>
        {/* Once saved, on to the new schedule's own page. */}
        {creating && <AssignmentEditor choices={frames.data ?? []} onSaved={(s) => navigate(`/schedule/${s.assignment.id}`)} />}
      </Modal>
    </>
  );
}
