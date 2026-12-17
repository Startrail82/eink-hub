import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Images, ShieldCheck, SlidersHorizontal, Trash2, Users, XCircle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, sourceGroups, type Place, type WeatherSettings as WeatherSettingsData } from '../lib/api';
import { LocationPicker } from '../components/LocationPicker';
import { WeatherSettings } from '../components/WeatherSettings';
import { useAction, useSettings, useSources } from '../lib/hooks';
import { SourcePanel } from '../components/SourcePanel';
import { sourceIcon } from '../components/NewCollection';
import { AboutLinks, UpdateNotice } from '../components/About';
import { languages, useI18n, type Lang, type MsgKey } from '../i18n';
import { NotificationSettings } from '../components/NotificationSettings';
import { AiSettings } from '../components/AiSettings';
import { AccountSettings, PasskeySettings, UsersSettings } from '../components/Accounts';
import { useIsAdmin, useMe } from '../lib/me';

const IMMICH_PERMISSIONS_URL = 'https://yayitazale.github.io/eink-hub/guide/immich#api-key-permissions';
const NASA_API_URL = 'https://api.nasa.gov/';
const UNSPLASH_DEVELOPERS_URL = 'https://unsplash.com/developers';
import { Button, Card, Field, Pill, SectionTitle, Segmented, Spinner, Toggle, cx, fieldWidth, inputClass, useConfirm, useToast } from '../components/ui';
import { Select } from '../components/Select';
import { ErrorDetail } from '../components/ErrorDetail';

type Tab = 'general' | 'sources' | 'security' | 'users';
const tabs: readonly Tab[] = ['general', 'sources', 'security', 'users'];

function LanguageSettings() {
  const { t, lang, setLang } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const admin = useIsAdmin();
  const change = async (l: Lang) => {
    setLang(l);
    // Members only change their own browser; the hub-wide language is an admin setting.
    if (!admin) return;
    try {
      // Hub-wide: also used for text drawn on the Canvas (welcome picture, photo dates).
      await api.put('/api/settings', { language: l });
      qc.invalidateQueries();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };
  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold">{t('settings.language')}</h2>
      <p className="mt-1 text-sm text-muted">{t('settings.language_hint')}</p>
      <div className={cx('mt-5', fieldWidth)}>
        <Select
          aria-label={t('settings.language')}
          value={lang}
          onChange={(v) => change(v as Lang)}
          options={languages.map((l) => ({ value: l.code, label: l.label }))}
        />
      </div>
    </Card>
  );
}

/** Where the hub is: for the weather, and to leave the home country out of photo locations. */
function HubLocationSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const save = useAction((location: Place | null) => api.put('/api/settings', { location }), { success: t('common.saved'), invalidate: [['settings'], ['weather']] });
  const legacy = !settings.data?.location && settings.data?.homeCountry;
  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold">{t('settings.location')}</h2>
      <p className="mt-1 mb-5 text-sm text-muted">{t('settings.location_hint')}</p>
      {legacy && <p className="mb-4 rounded-2xl bg-surface-2 p-4 text-sm">{t('settings.location_legacy', { country: settings.data!.homeCountry })}</p>}
      <LocationPicker value={settings.data?.location ?? null} onChange={(p) => save.mutate(p)} saving={save.isPending} />
    </Card>
  );
}

function ImmichSettings() {
  const { t } = useI18n();
  const confirm = useConfirm();
  const settings = useSettings();
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [test, setTest] = useState<{ ok: boolean; user?: string; error?: string; detail?: string } | null>(null);

  useEffect(() => {
    if (settings.data) setUrl(settings.data.immichUrl);
  }, [settings.data]);

  const save = useAction(() => api.put('/api/settings', { immichUrl: url, ...(key ? { immichApiKey: key } : {}) }), {
    success: t('settings.immich_saved'),
    invalidate: [['settings'], ['immich']],
  });
  const runTest = useAction(() => api.post<{ ok: boolean; user?: string; error?: string }>('/api/settings/immich/test', { url, apiKey: key || undefined }), {
    invalidate: [],
  });
  const remove = useAction(() => api.del('/api/settings/immich'), {
    success: t('settings.immich_removed'),
    invalidate: [['settings'], ['immich'], ['collections']],
  });
  const configured = !!settings.data?.immichUrl || !!settings.data?.immichApiKeySet;
  // The link sits wherever each language puts `{link}` in the sentence.
  const [before, after = ''] = t('settings.immich_hint', { link: '\u0000' }).split('\u0000');

  return (
    <>
      <p className="text-sm text-muted">
        {before}
        <a href={IMMICH_PERMISSIONS_URL} target="_blank" rel="noreferrer" className="font-semibold underline hover:text-ink">
          {t('settings.immich_hint_link')}
        </a>
        {after}
      </p>
      <div className="mt-5 space-y-4">
        <Field label={t('settings.immich_url')}>
          <input className={cx(inputClass, fieldWidth)} placeholder="http://192.168.1.20:2283" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <Field label="API key" hint={settings.data?.immichApiKeySet ? t('settings.immich_key_set') : undefined}>
          <input
            className={cx(inputClass, fieldWidth)}
            type="password"
            placeholder={settings.data?.immichApiKeySet ? '••••••••' : ''}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </Field>
        {test && (
          <p className={`flex items-center gap-2 text-sm font-medium ${test.ok ? 'text-leaf' : 'text-red-600'}`}>
            {test.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <XCircle className="size-4 shrink-0" />}
            <span className="min-w-0 [overflow-wrap:anywhere]">{test.ok ? t('settings.immich_connected', { user: test.user ?? '' }) : test.error}</span>
          </p>
        )}
        {test && !test.ok && <ErrorDetail detail={test.detail} />}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
            {t('common.save')}
          </Button>
          <Button loading={runTest.isPending} disabled={!url} onClick={() => runTest.mutate(undefined, { onSuccess: setTest })}>
            {t('settings.immich_test')}
          </Button>
          {configured && (
            <Button
              variant="danger"
              className="sm:ml-auto"
              loading={remove.isPending}
              onClick={async () =>
                (await confirm({ title: t('settings.immich_remove'), message: t('settings.immich_confirm_remove') })) &&
                remove.mutate(undefined, {
                  onSuccess: () => {
                    setUrl('');
                    setKey('');
                    setTest(null);
                  },
                })
              }
            >
              {t('settings.immich_remove')}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

function HubSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const [localUrl, setLocalUrl] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  useEffect(() => {
    if (!settings.data) return;
    setLocalUrl(settings.data.localUrl);
    setExternalUrl(settings.data.externalUrl);
  }, [settings.data]);
  const save = useAction(() => api.put('/api/settings', { localUrl, externalUrl }), { success: t('common.saved'), invalidate: [['settings']] });
  const source = settings.data && localUrl === settings.data.localUrl ? t(`localUrl.${settings.data.localUrlSource}` as MsgKey) : '';
  // Detected from Tailscale Serve (Unraid): shown as the placeholder, used while the field is empty.
  const tailscaleUrl = settings.data?.externalUrlSource === 'tailscale' ? settings.data.externalUrlEffective : '';
  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold">Hub</h2>
      <div className="mt-5 space-y-4">
        <Field label={t('settings.local_url')} hint={`${t('settings.local_url_hint')} ${source}`}>
          <input className={cx(inputClass, fieldWidth)} placeholder="http://192.168.1.10:8080" value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} />
        </Field>
        <Field
          label={t('settings.external_url')}
          hint={tailscaleUrl && !externalUrl ? `${t('settings.external_url_hint')} ${t('externalUrl.tailscale')}` : t('settings.external_url_hint')}
        >
          <input
            className={cx(inputClass, fieldWidth)}
            placeholder={tailscaleUrl || 'https://hub.example.ts.net'}
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
          />
        </Field>
        <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
          {t('common.save')}
        </Button>
      </div>
    </Card>
  );
}

const formatBytes = (n: number) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n < 10 && i ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
};

/** Settings → Photo sources → Uploads: how much the uploads take, and delete them all. */
function UploadsSettings() {
  const { t } = useI18n();
  const confirm = useConfirm();
  const usage = useQuery({ queryKey: ['uploads-usage'], queryFn: () => api.get<{ enabled: boolean; count: number; bytes: number }>('/api/settings/uploads') });
  const wipe = useAction(() => api.del('/api/settings/uploads/items'), {
    success: t('settings.uploads_deleted'),
    invalidate: [['uploads-usage'], ['collections'], ['images'], ['sources']],
  });
  const count = usage.data?.count ?? 0;
  return (
    <>
      <p className="text-sm text-muted">{t('settings.uploads_hint')}</p>
      <div className="mt-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm">
          <span className="font-semibold">{t('settings.uploads_usage')}</span>
          <span className="text-muted">{usage.data ? t('settings.uploads_usage_value', { count, size: formatBytes(usage.data.bytes) }) : '…'}</span>
          {count > 0 && (
            <Button
              variant="danger"
              size="sm"
              className="sm:ml-auto"
              icon={<Trash2 className="size-4" />}
              loading={wipe.isPending}
              onClick={async () =>
                (await confirm({ title: t('settings.uploads_delete_all'), message: t('settings.uploads_confirm_delete', { count }), danger: true })) && wipe.mutate()
              }
            >
              {t('settings.uploads_delete_all')}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** Settings → Photo sources → NASA picture of the day: an optional API key of its own (else DEMO_KEY). */
function ApodSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const [key, setKey] = useState('');
  const keySet = !!settings.data?.apodApiKeySet;
  const save = useAction(() => api.put('/api/settings', { apodApiKey: key }), { success: t('apod.key_saved'), invalidate: [['settings']] });
  const remove = useAction(() => api.del('/api/settings/apod/key'), { success: t('apod.key_removed'), invalidate: [['settings']] });
  // The link sits wherever each language puts `{link}` in the sentence.
  const [before, after = ''] = t('apod.settings_hint', { link: '\u0000' }).split('\u0000');
  return (
    <>
      <p className="text-sm text-muted">
        {before}
        <a href={NASA_API_URL} target="_blank" rel="noreferrer" className="font-semibold underline hover:text-ink">
          api.nasa.gov
        </a>
        {after}
      </p>
      <div className="mt-5 space-y-4">
        <Field label={t('apod.key')} hint={keySet ? t('settings.immich_key_set') : t('apod.key_demo')}>
          <input className={cx(inputClass, fieldWidth)} type="password" placeholder={keySet ? '••••••••' : 'DEMO_KEY'} value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" loading={save.isPending} disabled={!key.trim()} onClick={() => save.mutate(undefined, { onSuccess: () => setKey('') })}>
            {t('common.save')}
          </Button>
          {keySet && (
            <Button variant="danger" className="sm:ml-auto" loading={remove.isPending} onClick={() => remove.mutate()}>
              {t('apod.key_remove')}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** Settings → Photo sources → Unsplash: the Access Key that Unsplash collections need. */
function UnsplashSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const [key, setKey] = useState('');
  const [test, setTest] = useState<{ ok: boolean; error?: string; detail?: string } | null>(null);
  const keySet = !!settings.data?.unsplashAccessKeySet;
  const save = useAction(() => api.put('/api/settings', { unsplashAccessKey: key }), { success: t('unsplash.key_saved'), invalidate: [['settings'], ['sources']] });
  const runTest = useAction(() => api.post<{ ok: boolean; error?: string; detail?: string }>('/api/settings/unsplash/test', { accessKey: key || undefined }), { invalidate: [] });
  const remove = useAction(() => api.del('/api/settings/unsplash/key'), { success: t('unsplash.key_removed'), invalidate: [['settings'], ['sources']] });
  // The link sits wherever each language puts `{link}` in the sentence.
  const [before, after = ''] = t('unsplash.settings_hint', { link: '\u0000' }).split('\u0000');
  return (
    <>
      <p className="text-sm text-muted">
        {before}
        <a href={UNSPLASH_DEVELOPERS_URL} target="_blank" rel="noreferrer" className="font-semibold underline hover:text-ink">
          unsplash.com/developers
        </a>
        {after}
      </p>
      <div className="mt-5 space-y-4">
        <Field label={t('unsplash.key')} hint={keySet ? t('settings.immich_key_set') : undefined}>
          <input className={cx(inputClass, fieldWidth)} type="password" placeholder={keySet ? '••••••••' : ''} value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
        {test && (
          <p className={`flex items-center gap-2 text-sm font-medium ${test.ok ? 'text-leaf' : 'text-red-600'}`}>
            {test.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <XCircle className="size-4 shrink-0" />}
            <span className="min-w-0 [overflow-wrap:anywhere]">{test.ok ? t('unsplash.key_ok') : test.error}</span>
          </p>
        )}
        {test && !test.ok && <ErrorDetail detail={test.detail} />}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" loading={save.isPending} disabled={!key.trim()} onClick={() => save.mutate(undefined, { onSuccess: () => setKey('') })}>
            {t('common.save')}
          </Button>
          <Button loading={runTest.isPending} disabled={!key.trim() && !keySet} onClick={() => runTest.mutate(undefined, { onSuccess: setTest })}>
            {t('settings.immich_test')}
          </Button>
          {keySet && (
            <Button variant="danger" className="sm:ml-auto" loading={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: () => setTest(null) })}>
              {t('unsplash.key_remove')}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** How each source with a block of its own is set up, by source id. A source not here has nothing to set up. */
const sourceSettings: Record<string, () => ReactNode> = {
  uploads: () => <UploadsSettings />,
  immich: () => <ImmichSettings />,
  ai: () => <AiSettings />,
  apod: () => <ApodSettings />,
  unsplash: () => <UnsplashSettings />,
  // One weather service for the whole Hub: the weather report uses it, and so do labels and prompts.
  weather: () => <WeatherSettings />,
};

/**
 * Settings → Photo sources: the sources in their groups, in the order the server lists them. One
 * opens at a time; the open one is in the URL (`?tab=sources&source=immich`), so a link can open it.
 */
function SourcesTab() {
  const { t } = useI18n();
  const sources = useSources();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const openId = params.get('source');
  const toggle = (id: string) => setParams(openId === id ? { tab: 'sources' } : { tab: 'sources', source: id }, { replace: true });
  const usage = useQuery({ queryKey: ['uploads-usage'], queryFn: () => api.get<{ count: number; bytes: number }>('/api/settings/uploads') });
  const weather = useQuery({ queryKey: ['settings', 'weather'], queryFn: () => api.get<WeatherSettingsData>('/api/settings/weather') });
  if (sources.isLoading) return <Spinner />;
  const setUp = <Pill tone="ok">{t('settings.source_configured')}</Pill>;
  // How a source stands when it is on and set up; most say nothing.
  const ready: Record<string, ReactNode> = {
    uploads: usage.data && usage.data.count > 0 && <Pill>{t('settings.uploads_usage_value', { count: usage.data.count, size: formatBytes(usage.data.bytes) })}</Pill>,
    immich: setUp,
    ai: setUp,
    unsplash: setUp,
    apod: settings.data && !settings.data.apodApiKeySet && <Pill>DEMO_KEY</Pill>,
    weather: weather.data && <Pill tone="ok">{weather.data.providers.find((p) => p.id === weather.data.provider)?.name ?? weather.data.provider}</Pill>,
  };
  const list = (sources.data ?? []).filter((s) => sourceIcon(s.id));
  return (
    <>
      {sourceGroups.map((g) => {
        const inGroup = list.filter((s) => s.group === g);
        if (!inGroup.length) return null;
        return (
          <section key={g} className="space-y-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2.5 px-1">
              <h2 className="text-[11px] font-bold tracking-[0.12em] text-ink-2 uppercase">{t(`settings.group_${g}` as MsgKey)}</h2>
              <p className="text-xs text-muted">{t(`settings.group_${g}_hint` as MsgKey)}</p>
            </div>
            {inGroup.map((s) => (
              <SourcePanel key={s.id} source={s} open={openId === s.id} onToggle={() => toggle(s.id)} ready={ready[s.id]}>
                {sourceSettings[s.id]?.()}
              </SourcePanel>
            ))}
          </section>
        );
      })}
    </>
  );
}

function StatsSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const save = useAction((on: boolean) => api.put('/api/settings', { statsEnabled: on }), { invalidate: [['settings'], ['frames']] });
  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold">{t('settings.stats')}</h2>
      <div className="mt-5">
        <Toggle label={t('settings.stats_toggle')} hint={t('settings.stats_hint')} checked={!!settings.data?.statsEnabled} onChange={(on) => save.mutate(on)} />
      </div>
    </Card>
  );
}

export function SettingsPage() {
  const { t } = useI18n();
  const settings = useSettings();
  const me = useMe();
  const admin = useIsAdmin();
  const accounts = !me?.authDisabled;
  // The tab is in the URL, so a "set it up in Settings" link can open the right one.
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') as Tab | null;
  const tab: Tab = asked && tabs.includes(asked) ? asked : 'general';
  const setTab = (v: Tab) => setParams(v === 'general' ? {} : { tab: v }, { replace: true });
  if (settings.isLoading) return <Spinner />;
  const label = (icon: ReactNode, text: string) => (
    <span className="inline-flex items-center gap-1.5">
      {icon}
      {text}
    </span>
  );
  return (
    <>
      <SectionTitle title={t('nav.settings')} />
      <Segmented
        value={tab}
        onChange={setTab}
        className="mb-6 max-w-full overflow-x-auto scrollbar-none"
        options={[
          { value: 'general' as const, label: label(<SlidersHorizontal className="size-3.5" />, t('settings.tab_general')) },
          ...(admin ? [{ value: 'sources' as const, label: label(<Images className="size-3.5" />, t('settings.tab_sources')) }] : []),
          ...(accounts ? [{ value: 'security' as const, label: label(<ShieldCheck className="size-3.5" />, t('settings.tab_security')) }] : []),
          ...(admin && accounts ? [{ value: 'users' as const, label: label(<Users className="size-3.5" />, t('settings.tab_users')) }] : []),
        ]}
      />
      {tab === 'general' && (
        <div className="grid max-w-2xl gap-6">
          <LanguageSettings />
          <NotificationSettings />
          {admin && (
            <>
              <HubLocationSettings />
              <HubSettings />
              <StatsSettings />
            </>
          )}
          {/* The sidebar shows these on desktop; on mobile this is the only place. */}
          <div className="space-y-3 md:hidden">
            <UpdateNotice />
            <AboutLinks className="text-[12px]" />
          </div>
        </div>
      )}
      {tab === 'sources' && admin && (
        <div className="grid max-w-2xl gap-6">
          <div className="space-y-1 text-sm text-muted">
            <p>{t('settings.sources_hint')}</p>
            <p>{t('settings.sources_enabled_hint')}</p>
          </div>
          <SourcesTab />
        </div>
      )}
      {tab === 'security' && accounts && (
        <div className="grid max-w-2xl gap-6">
          <AccountSettings />
          <PasskeySettings />
        </div>
      )}
      {tab === 'users' && admin && accounts && (
        <div className="max-w-2xl">
          <UsersSettings />
        </div>
      )}
    </>
  );
}
