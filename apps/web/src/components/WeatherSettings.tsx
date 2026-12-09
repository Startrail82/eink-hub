import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { api, type WeatherNow, type WeatherSettings as WeatherSettingsData, type WeatherTestResult } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useI18n } from '../i18n';
import { Button, Card, Field, Segmented, inputClass } from './ui';
import { Select } from './Select';
import { ErrorDetail } from './ErrorDetail';

/** Where the weather comes from. One source for the whole Hub. */
export function WeatherSettings() {
  const { t } = useI18n();
  const weather = useQuery({ queryKey: ['settings', 'weather'], queryFn: () => api.get<WeatherSettingsData>('/api/settings/weather') });
  const now = useQuery({ queryKey: ['weather', 'now'], queryFn: () => api.get<WeatherNow>('/api/weather'), staleTime: 60_000 });
  const [provider, setProvider] = useState('');
  const [key, setKey] = useState('');
  const [test, setTest] = useState<WeatherTestResult | null>(null);
  // A result is for the source and key it was run with.
  useEffect(() => setTest(null), [provider, key]);

  useEffect(() => {
    if (weather.data) setProvider(weather.data.provider);
  }, [weather.data]);

  const save = useAction(() => api.put('/api/settings/weather', { provider, ...(key ? { apiKey: key } : {}) }), {
    success: t('common.saved'),
    invalidate: [['settings', 'weather'], ['weather']],
  });

  // Saved on its own, at once: it is not part of the source and its key.
  const saveUnit = useAction((unit: 'c' | 'f') => api.put('/api/settings/weather', { unit }), { success: t('common.saved'), invalidate: [['settings', 'weather'], ['weather']] });

  const runTest = useAction(() => api.post<WeatherTestResult>('/api/settings/weather/test', { provider, ...(key ? { apiKey: key } : {}) }), { invalidate: [] });

  const providers = weather.data?.providers ?? [];
  const chosen = providers.find((p) => p.id === provider);
  // The saved key belongs to the saved provider only.
  const keySet = !!weather.data?.apiKeySet && provider === weather.data.provider;
  const w = now.data?.weather;
  const f = weather.data?.unit === 'f';
  // The service answers in °C; shown in the hub's unit.
  const deg = (n: number) => Math.round(f ? (n * 9) / 5 + 32 : n);

  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold">{t('weather.title')}</h2>
      <p className="mt-1 text-sm text-muted">{t('weather.hint')}</p>
      <div className="mt-5 space-y-4">
        <Field label={t('weather.provider')} group>
          <Select aria-label={t('weather.provider')} value={provider} onChange={setProvider} options={providers.map((p) => ({ value: p.id, label: p.name }))} />
        </Field>
        {chosen && chosen.key !== 'none' && (
          <Field label={t('weather.key')} hint={keySet ? t('settings.immich_key_set') : undefined}>
            <input className={inputClass} type="password" autoComplete="off" placeholder={keySet ? '••••••••' : ''} value={key} onChange={(e) => setKey(e.target.value)} />
          </Field>
        )}
        {test && (
          <p className={`flex items-center gap-2 text-sm font-medium ${test.ok ? 'text-leaf' : 'text-red-600'}`}>
            {test.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <XCircle className="size-4 shrink-0" />}
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {test.ok ? t('weather.connected', { provider: test.provider, temp: deg(test.temperature ?? 0), place: test.place }) : test.error}
            </span>
          </p>
        )}
        {test && !test.ok && <ErrorDetail detail={test.detail} />}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => setKey('') })}>
            {t('common.save')}
          </Button>
          {provider !== '' && (
            <Button loading={runTest.isPending} onClick={() => runTest.mutate(undefined, { onSuccess: setTest })}>
              {t('weather.test')}
            </Button>
          )}
        </div>
        {now.data && (
          <p className="rounded-2xl bg-surface-2 p-4 text-sm">
            {!now.data.place
              ? t('weather.no_location')
              : w
                ? `${w.low == null || w.high == null ? t('weather.now_simple', { place: now.data.place.name, temp: deg(w.temperature) }) : t('weather.now', { place: now.data.place.name, temp: deg(w.temperature), low: deg(w.low), high: deg(w.high) })}${w.rain === null ? '' : ` · ${t('weather.rain', { n: Math.round(w.rain) })}`}`
                : now.data.error}
            {!w && <ErrorDetail detail={now.data.detail} className="mt-1" />}
          </p>
        )}
        <div className="border-t border-line pt-4">
          <Field label={t('weather.unit')} hint={t('weather.unit_hint')} group>
            <Segmented
              value={weather.data?.unit ?? 'c'}
              onChange={(v) => saveUnit.mutate(v)}
              options={[
                { value: 'c' as const, label: '\u00b0C \u00b7 km/h' },
                { value: 'f' as const, label: '\u00b0F \u00b7 mph' },
              ]}
            />
          </Field>
        </div>
      </div>
    </Card>
  );
}
