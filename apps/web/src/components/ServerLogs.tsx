import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { api, type LogEntry, type LogLevel } from '../lib/api';
import { useAction, useFrames } from '../lib/hooks';
import { useI18n, type MsgKey } from '../i18n';
import { Card, Empty, Segmented, Spinner, cx } from './ui';
import { LogToolbar } from './LogToolbar';
import { Select } from './Select';

const LEVELS: LogLevel[] = ['info', 'warn', 'error'];
const COLOR: Record<LogLevel, string> = { debug: 'text-muted', info: 'text-muted', warn: 'text-amber-600', error: 'text-red-600' };
/** Warnings and errors stand out from the routine lines. */
const ROW: Record<LogLevel, string> = { debug: '', info: '', warn: 'bg-amber-500/10', error: 'bg-red-500/10' };

/** Live tail of the Hub's own log (kept in memory by the server, the last 2000 lines since it started). */
export function ServerLogs() {
  const { t } = useI18n();
  const frames = useFrames();
  const [level, setLevel] = useState<LogLevel>('info');
  const [frame, setFrame] = useState('');
  const [q, setQ] = useState('');
  const params = new URLSearchParams({ level, limit: '500', ...(frame ? { frame } : {}), ...(q ? { q } : {}) });
  const logs = useQuery({ queryKey: ['logs', 'hub', level, frame, q], queryFn: () => api.get<LogEntry[]>(`/api/logs?${params}`), refetchInterval: 5000 });
  const clear = useAction(() => api.del('/api/logs'), { success: t('logs.cleared'), invalidate: [['logs', 'hub']] });
  const rows = [...(logs.data ?? [])].reverse();
  const frameNames = new Map((frames.data ?? []).map((f) => [f.id, f.name]));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('logs.hub_hint')}</p>
      <LogToolbar
        filters={
          <>
            <Segmented value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l, label: t(`logs.level_${l}` as MsgKey) }))} />
            <CanvasFilter value={frame} onChange={setFrame} />
          </>
        }
        q={q}
        onQ={setQ}
        onRefresh={() => logs.refetch()}
        refreshing={logs.isFetching}
        onDownload={() => (window.location.href = '/api/logs/download')}
        onClear={rows.length ? () => clear.mutate(undefined) : undefined}
        clearing={clear.isPending}
      />
      {logs.isLoading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty icon={<ScrollText className="size-6" />} title={t('logs.empty')} />
      ) : (
        <Card className="max-h-[70vh] overflow-auto p-4 font-mono text-[12px] leading-relaxed">
          {rows.map((e, i) => (
            <LogLine key={i} entry={e} frameName={e.frame === undefined ? undefined : frameNames.get(e.frame)} />
          ))}
        </Card>
      )}
    </div>
  );
}

/** "All Canvases" or one of them; shared by both views of the Logs page. */
export function CanvasFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const frames = useFrames();
  return (
    <div className="w-full sm:w-[200px]">
      <Select
        aria-label={t('logs.canvas')}
        value={value}
        onChange={onChange}
        options={[{ value: '', label: t('logs.all_canvases') }, ...(frames.data ?? []).map((f) => ({ value: String(f.id), label: f.name }))]}
      />
    </div>
  );
}

/** One line: time, level and message, with the Canvas it is about; its structured data folds under it. */
function LogLine({ entry: e, frameName }: { entry: LogEntry; frameName?: string }) {
  const { t } = useI18n();
  // The error message is what most lines are read for: shown inline, the rest folded.
  const err = typeof e.data?.err === 'string' ? e.data.err : undefined;
  const rest = e.data ? Object.fromEntries(Object.entries(e.data).filter(([k]) => k !== 'err')) : {};
  const hasRest = Object.keys(rest).length > 0;
  return (
    <div className={cx('-mx-2 rounded-lg border-b border-line/40 px-2 py-1 last:border-0 [overflow-wrap:anywhere]', ROW[e.level])}>
      <span className="text-muted">{new Date(e.t).toLocaleString()}</span>{' '}
      <span className={cx('font-bold uppercase', COLOR[e.level])}>{e.level}</span>{' '}
      {frameName && <span className="text-muted">[{frameName}] </span>}
      <span>{e.msg}</span>
      {err && <span className={COLOR[e.level]}>: {err}</span>}
      {hasRest && (
        <details className="text-muted">
          <summary className="cursor-pointer select-none hover:text-ink">{t('logs.detail')}</summary>
          <pre className="whitespace-pre-wrap">{JSON.stringify(rest, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}
