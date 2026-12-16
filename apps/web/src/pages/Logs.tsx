import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Album, Bell, Camera, CheckCircle2, Cloud, CloudSun, Flower, Frame as FrameIcon, Landmark, Sparkles, Telescope, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, type ServiceErrorEntry, type ServiceName } from '../lib/api';
import { useAction } from '../lib/hooks';
import { dateTime, relativeTime } from '../lib/format';
import { useI18n, type MsgKey } from '../i18n';
import { Card, Empty, SectionTitle, Segmented, Spinner } from '../components/ui';
import { Select } from '../components/Select';
import { CanvasFilter, ServerLogs } from '../components/ServerLogs';
import { LogToolbar } from '../components/LogToolbar';

type View = 'hub' | 'services';
const SERVICES: ServiceName[] = ['immich', 'canvas', 'switchbot', 'ai', 'weather', 'apod', 'commons', 'unsplash', 'gphotos', 'notifications'];
/** The same icons the menu and Settings use for these, where there is one. */
const SERVICE_ICON: Record<ServiceName, LucideIcon> = { immich: Flower, canvas: FrameIcon, switchbot: Cloud, ai: Sparkles, weather: CloudSun, apod: Telescope, commons: Landmark, unsplash: Camera, gphotos: Album, notifications: Bell };

/** Admins only: failures of outside services (kept in the database) and the Hub's own log. */
export function LogsPage() {
  const { t } = useI18n();
  const [view, setView] = useState<View>('hub');
  return (
    <>
      <SectionTitle title={t('nav.logs')} />
      <Segmented
        value={view}
        onChange={setView}
        className="mb-6 max-w-full overflow-x-auto scrollbar-none"
        options={[
          { value: 'hub', label: t('logs.tab_hub') },
          { value: 'services', label: t('logs.tab_services') },
        ]}
      />
      {view === 'services' ? <ServiceErrors /> : <ServerLogs />}
    </>
  );
}

function useServiceName() {
  const { t } = useI18n();
  return (s: ServiceName) =>
    ({ immich: 'Immich', canvas: t('logs.canvas'), switchbot: 'SwitchBot', ai: t('settings.tab_ai'), weather: t('weather.title'), apod: 'NASA APOD', commons: 'Wikimedia Commons', unsplash: 'Unsplash', gphotos: 'Google Photos', notifications: t('settings.notifications') })[s];
}

function ServiceErrors() {
  const { t } = useI18n();
  const name = useServiceName();
  const [service, setService] = useState('');
  const [frame, setFrame] = useState('');
  const [q, setQ] = useState('');
  const list = useQuery({
    queryKey: ['logs', 'services', service],
    queryFn: () => api.get<ServiceErrorEntry[]>(`/api/logs/services${service ? `?service=${service}` : ''}`),
    refetchInterval: 15_000,
  });
  const clear = useAction(() => api.del('/api/logs/services'), { success: t('logs.cleared'), invalidate: [['logs', 'services']] });
  // At most a few hundred entries: the Canvas and the text are filtered here.
  const needle = q.trim().toLowerCase();
  const rows = (list.data ?? []).filter(
    (e) => (!frame || String(e.frameId) === frame) && (!needle || searchText(e, name(e.service), t(`logs.action_${e.action}` as MsgKey)).includes(needle)),
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('logs.services_hint')}</p>
      <LogToolbar
        filters={
          <>
            <div className="w-full sm:w-[200px]">
              <Select
                aria-label={t('logs.all_services')}
                value={service}
                onChange={setService}
                options={[{ value: '', label: t('logs.all_services') }, ...SERVICES.map((s) => ({ value: s, label: name(s) }))]}
              />
            </div>
            <CanvasFilter value={frame} onChange={setFrame} />
          </>
        }
        q={q}
        onQ={setQ}
        onRefresh={() => list.refetch()}
        refreshing={list.isFetching}
        // In English and with the Hub's version, from the server: ready to attach to an issue.
        onDownload={() => (window.location.href = `/api/logs/services/download?${new URLSearchParams({ ...(service ? { service } : {}), ...(frame ? { frame } : {}), ...(q ? { q } : {}) })}`)}
        onClear={list.data?.length ? () => clear.mutate(undefined) : undefined}
        clearing={clear.isPending}
      />
      {list.isLoading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty icon={<CheckCircle2 className="size-6" />} title={list.data?.length ? t('logs.empty') : t('logs.services_empty')} />
      ) : (
        <Card className="max-h-[70vh] overflow-auto p-4 font-mono text-[12px] leading-relaxed">
          {rows.map((e) => (
            <ServiceErrorLine key={e.id} entry={e} serviceName={name(e.service)} />
          ))}
        </Card>
      )}
    </div>
  );
}

/** Everything an entry shows, lowercased, for the search field. */
function searchText(e: ServiceErrorEntry, service: string, action: string) {
  return [service, action, e.frameName, e.collectionName, e.context, e.message, e.detail].filter(Boolean).join(' ').toLowerCase();
}

/**
 * One failure as a log line, like the Hub log: when, which service, what the Hub was doing and for
 * which Canvas or collection, then the message. Repeats and the technical text fold under it.
 */
function ServiceErrorLine({ entry: e, serviceName }: { entry: ServiceErrorEntry; serviceName: string }) {
  const { t } = useI18n();
  return (
    <div className="-mx-2 rounded-lg border-b border-line/40 px-2 py-1 last:border-0 [overflow-wrap:anywhere]">
      <span className="text-muted" title={relativeTime(e.lastAt)}>
        {new Date(e.lastAt).toLocaleString()}
      </span>{' '}
      <span className="inline-flex items-center gap-1 font-bold text-amber-600">
        <ServiceIcon service={e.service} />
        {serviceName}
      </span>{' '}
      <span className="text-muted">
        {t(`logs.action_${e.action}` as MsgKey)}
        {e.frameId !== null && (
          <>
            {' · '}
            <Link to={`/frames/${e.frameId}`} className="underline-offset-2 hover:text-ink hover:underline">
              {e.frameName ?? `#${e.frameId}`}
            </Link>
          </>
        )}
        {e.collectionId !== null && (
          <>
            {' · '}
            <Link to={`/collections?album=${e.collectionId}`} className="underline-offset-2 hover:text-ink hover:underline">
              {e.collectionName ?? `#${e.collectionId}`}
            </Link>
          </>
        )}
        {e.context && <> · {e.context}</>}
      </span>
      {e.count > 1 && (
        <span className="ml-1 rounded-full bg-amber-500/15 px-1.5 text-[11px] font-bold text-amber-600" title={t('logs.repeated', { n: e.count, time: dateTime(e.firstAt) })}>
          ×{e.count}
        </span>
      )}{' '}
      <span>{e.message}</span>
      {(e.detail || e.count > 1) && (
        <details className="text-muted">
          <summary className="cursor-pointer select-none hover:text-ink">{t('logs.detail')}</summary>
          {e.count > 1 && <div>{t('logs.repeated', { n: e.count, time: dateTime(e.firstAt) })}</div>}
          {e.detail && <pre className="whitespace-pre-wrap">{e.detail}</pre>}
        </details>
      )}
    </div>
  );
}

function ServiceIcon({ service }: { service: ServiceName }) {
  const Icon = SERVICE_ICON[service];
  return <Icon className="size-3 shrink-0" strokeWidth={2.25} />;
}
