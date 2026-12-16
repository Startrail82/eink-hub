import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Frame as FrameIcon, Hourglass, Images } from 'lucide-react';
import { api, thumbUrl, type Frame, type OverviewDay } from '../lib/api';
import { useCollections } from '../lib/hooks';
import { clock, dayTitle } from '../lib/format';
import { useI18n } from '../i18n';
import { Pill, Spinner, cx } from './ui';

const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DAYS = 7;

/** The collection's cover, to tell collections apart at a glance; a neutral placeholder without one. */
function Cover({ imageId, compact }: { imageId: number | null | undefined; compact: boolean }) {
  const size = compact ? 'size-8 rounded-lg' : 'size-10 rounded-xl';
  return imageId ? (
    <img src={thumbUrl(imageId)} alt="" loading="lazy" className={cx(size, 'shrink-0 object-cover')} />
  ) : (
    <span className={cx(size, 'flex shrink-0 items-center justify-center bg-line text-muted')} aria-hidden>
      <Images className="size-4" />
    </span>
  );
}

/**
 * The coming week as a timeline: one line down the left, a day after another, and on it each
 * change with its time, the collection it shows and (with `showFrame`, every Canvas at once) the
 * Canvas. Today starts with a "now" mark. `assignmentId` keeps only the changes of one schedule.
 * `compact` is for inside a page that has more above it (a Canvas, a schedule).
 */
export function Timeline({ frames, showFrame = false, compact = false, assignmentId }: { frames: Frame[]; showFrame?: boolean; compact?: boolean; assignmentId?: number }) {
  const { t } = useI18n();
  const collections = useCollections();
  const covers = new Map(collections.data?.map((c) => [c.id, c.coverImageId]));
  const overviews = useQueries({
    queries: frames.map((frame) => ({
      queryKey: ['frames', frame.id, 'overview', frame.paused, frame.pausedUntil, frame.assignments.map((a) => `${a.id}:${a.enabled}:${a.pausedUntil}:${a.collectionId}:${a.nextChange}:${JSON.stringify(a.schedule)}`).join('|')],
      queryFn: () => api.get<OverviewDay[]>(`/api/frames/${frame.id}/overview?days=${DAYS}`),
      refetchInterval: 60_000,
    })),
  });
  if (overviews.some((o) => o.isLoading)) return <Spinner />;
  // The hub groups by its own timezone; regroup by this browser's days, which is what the
  // clock times below and "Today" are shown in.
  const items = overviews
    .flatMap((o, n) => (o.data ?? []).flatMap((d) => d.items.map((it) => ({ ...it, frameId: frames[n].id, frameName: frames[n].name }))))
    .filter((it) => assignmentId === undefined || it.assignmentId === assignmentId)
    .sort((x, y) => x.at - y.at || x.frameName.localeCompare(y.frameName));
  if (!items.length) return <p className="text-sm text-muted">{t('week.none')}</p>;
  const dayAt = (i: number) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + i);
    return localKey(d);
  };
  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = dayAt(i);
    return { date, items: items.filter((it) => localKey(new Date(it.at)) === date) };
  });
  const today = dayAt(0);
  const tomorrow = dayAt(1);
  // Left column: the times, then the line with its dots, then the cards.
  const timeCol = compact ? 'w-12' : 'w-14';

  return (
    <ol className="relative">
      {/* The line itself, behind every dot. */}
      <span aria-hidden className={cx('absolute top-2 bottom-2 w-px -translate-x-1/2 bg-line', compact ? 'left-[4.125rem]' : 'left-[4.625rem]')} />
      {days.map((day) => {
        const title = dayTitle(day.date);
        const label = day.date === today ? t('week.today') : day.date === tomorrow ? t('week.tomorrow') : title.weekday;
        const isToday = day.date === today;
        return (
          <li key={day.date} className={cx(compact ? 'pb-3' : 'pb-5', 'last:pb-0')}>
            {/* The day: a bigger dot on the line, its name beside it. */}
            <div className="flex items-center gap-3">
              <span className={cx(timeCol, 'shrink-0')} />
              <span className={cx('relative z-10 size-3 shrink-0 rounded-full ring-4 ring-surface', isToday ? 'bg-accent' : 'bg-ink-2')} />
              <h3 className={cx('flex min-w-0 items-baseline gap-2', compact ? 'text-sm' : 'text-[15px]')}>
                <span className="font-bold first-letter:uppercase">{label}</span>
                <span className="truncate text-xs text-muted first-letter:uppercase">{day.date === today || day.date === tomorrow ? `${title.weekday} ${title.rest}` : title.rest}</span>
              </h3>
            </div>
            <ol className={cx(compact ? 'mt-1.5 space-y-1.5' : 'mt-2 space-y-2')}>
              {/* Today: changes still waiting for the Canvas were due already, so they come before "now"; then the coming ones. */}
              {[...day.items.filter((i) => i.pending), ...(isToday ? (['now'] as const) : []), ...day.items.filter((i) => !i.pending)].map((i) =>
                i === 'now' ? (
                <li key="now" className="flex items-center gap-3">
                  <span className={cx(timeCol, 'shrink-0 text-right text-[11px] font-bold tracking-wider text-accent uppercase')}>{t('timeline.now')}</span>
                  <span className="relative z-10 ml-[3px] size-1.5 shrink-0 rounded-full bg-accent" />
                  <span className="h-px flex-1 bg-accent/40" />
                </li>
                ) : (
                <li key={`${i.assignmentId}-${i.at}`} className="flex items-center gap-3">
                  {/* A waiting change has no time: an hourglass here (the word would not fit), "Pending" in the row. */}
                  <span className={cx(timeCol, 'flex shrink-0 justify-end font-bold tabular-nums', compact ? 'text-xs' : 'text-sm', i.pending && 'text-warn')}>
                    {i.pending ? <Hourglass className="size-4" aria-label={t('detail.pending')} /> : clock(i.at)}
                  </span>
                  <span className={cx('relative z-10 ml-[2px] size-2 shrink-0 rounded-full ring-4 ring-surface', i.pending ? 'bg-warn' : 'bg-muted')} />
                  {/* Two targets per change: the whole row opens the schedule; with every Canvas, the Canvas's
                      name under the collection's opens the Canvas. Text lines are cut, never the chip or cover. */}
                  <div className={cx('relative flex min-w-0 flex-1 items-center gap-3 rounded-2xl bg-surface-2 transition hover:bg-line', compact ? 'p-1.5 pr-3' : 'p-2 pr-3')}>
                    <Link to={`/schedule/${i.assignmentId}`} className="absolute inset-0 rounded-2xl" aria-label={i.collection} />
                    <Cover imageId={covers.get(i.collectionId)} compact={compact} />
                    <div className="min-w-0 flex-1">
                      <p className={cx('truncate font-semibold text-ink-2', compact ? 'text-xs' : 'text-sm')}>{i.collection}</p>
                      {showFrame && (
                        <Link
                          to={`/frames/${i.frameId}`}
                          className="relative z-10 inline-flex max-w-full items-center gap-1 text-xs text-muted transition hover:text-ink hover:underline"
                        >
                          <FrameIcon className="size-3 shrink-0" aria-hidden />
                          <span className="truncate">{i.frameName}</span>
                        </Link>
                      )}
                    </div>
                    {i.pending && (
                      <Pill tone="warn" className="shrink-0">
                        {t('detail.pending')}
                      </Pill>
                    )}
                  </div>
                </li>
              ))}
              {!day.items.length && (
                <li className="flex items-center gap-3">
                  <span className={cx(timeCol, 'shrink-0')} />
                  <span className="ml-[3px] size-1.5 shrink-0" />
                  <span className={cx('text-muted', compact ? 'text-xs' : 'text-sm')}>{t('week.empty_day')}</span>
                </li>
              )}
            </ol>
          </li>
        );
      })}
    </ol>
  );
}
