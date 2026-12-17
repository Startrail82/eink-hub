import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { api, type SourceInfo } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useI18n } from '../i18n';
import { sourceIcon, sourceRowHint, sourceRowName } from './NewCollection';
import { Card, Pill, cx } from './ui';

/**
 * One source in Settings → Photo sources: a row with its name, how it stands and the switch that
 * turns it on or off, which opens in place to show its settings. A source that is off is not
 * offered when creating a collection; its settings stay. A source with nothing to set up (no
 * `children`) is a row that does not open.
 */
export function SourcePanel({
  source,
  open,
  onToggle,
  ready,
  children,
}: {
  source: SourceInfo;
  open: boolean;
  onToggle: () => void;
  /** How it stands when it is on and set up, e.g. "Set up" or what it holds. Nothing by default. */
  ready?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const { id, enabled: on } = source;
  const ref = useRef<HTMLDivElement>(null);
  const toggle = useAction((enabled: boolean) => api.put(`/api/settings/sources/${id}`, { enabled }), {
    invalidate: [['sources'], ['settings'], ['uploads-usage']],
  });
  // Opened from a link (`?source=`): bring it into view.
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  const status = !on ? (
    <Pill className="border border-dashed border-line bg-transparent text-muted">{t('sources.card_disabled')}</Pill>
  ) : !source.configured ? (
    <Pill tone="warn">{t('sources.card_not_configured')}</Pill>
  ) : (
    ready
  );
  const name = sourceRowName(id, t);
  const opens = !!children;
  const head = (
    <>
      <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-2xl border border-line/60 bg-surface-2 text-ink-2 [&>svg]:size-5', !on && 'opacity-60')}>
        {sourceIcon(id)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block text-[15px] font-bold', !on && 'text-muted')}>{name}</span>
        <span className="hidden truncate text-[13px] text-muted sm:block">{sourceRowHint(id, t)}</span>
        {status && <span className="mt-0.5 flex sm:hidden">{status}</span>}
      </span>
      {status && <span className="hidden shrink-0 sm:flex">{status}</span>}
    </>
  );
  return (
    <Card className="overflow-hidden" ref={ref}>
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
        {opens ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={`source-${id}`}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl text-left"
          >
            {head}
            <ChevronDown className={cx('size-4 shrink-0 text-muted transition-transform duration-200', open && 'rotate-180')} />
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3 pr-7">{head}</div>
        )}
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--ink)]"
          aria-label={`${name}: ${t(on ? 'settings.source_enabled' : 'sources.card_disabled')}`}
          title={t(on ? 'settings.source_enabled' : 'sources.card_disabled')}
          checked={on}
          disabled={toggle.isPending}
          onChange={(e) => toggle.mutate(e.target.checked)}
        />
      </div>
      {opens && open && (
        <div id={`source-${id}`} className="source-in border-t border-line px-5 pt-5 pb-6 sm:pl-[72px]">
          {children}
        </div>
      )}
    </Card>
  );
}
