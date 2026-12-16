import { CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useI18n, type MsgKey } from '../i18n';
import { PushDeniedError, currentSubscription, pushSupport, subscribePush, unsubscribePush } from '../lib/push';
import { useIsAdmin } from '../lib/me';
import { Button, Card, Field, Toggle, fieldWidth, inputClass } from './ui';

interface AlertSettings {
  enabled: boolean;
  threshold: number;
  webhook: string;
}

interface TestResult {
  push: { sent: number; failed: number };
  webhook: 'ok' | 'none' | 'error';
}

/** Per-device push (everyone) and the low-battery alert settings (admins). */
function PushBlock() {
  const { t } = useI18n();
  const support = pushSupport();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (support === 'ok') currentSubscription().then((s) => setOn(!!s), () => setOn(false));
  }, [support]);
  const toggle = useAction(
    async (enable: boolean) => {
      try {
        await (enable ? subscribePush() : unsubscribePush());
        setOn(enable);
      } catch (e) {
        throw e instanceof PushDeniedError ? new Error(t('settings.push_denied')) : e;
      }
    },
    { invalidate: [] },
  );
  if (support !== 'ok') {
    const msg = { insecure: t('settings.push_insecure'), 'ios-install': t('settings.push_ios'), unsupported: t('settings.push_unsupported') }[support];
    return <p className="text-sm text-muted">{msg}</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Off is bordered: a ghost button would vanish against the card. */}
      <Button variant={on ? 'secondary' : 'primary'} loading={toggle.isPending} disabled={on === null} onClick={() => toggle.mutate(!on)}>
        {on ? t('settings.push_disable') : t('settings.push_enable')}
      </Button>
      {on && <span className="text-xs text-muted">{t('settings.push_on')}</span>}
    </div>
  );
}

function AlertFields() {
  const { t } = useI18n();
  const [threshold, setThreshold] = useState('20');
  const [webhook, setWebhook] = useState('');
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    api.get<AlertSettings>('/api/settings/alerts').then((a) => {
      setEnabled(a.enabled);
      setThreshold(String(a.threshold));
      setWebhook(a.webhook);
    }, () => {});
  }, []);
  const save = useAction(
    (patch: Partial<AlertSettings>) => api.put<AlertSettings>('/api/settings/alerts', patch),
    { success: t('common.saved'), invalidate: [['settings'], ['frames']] },
  );
  // The result stays on the card, above the buttons, like the other "Test" buttons in Settings.
  const [result, setResult] = useState<TestResult | null>(null);
  const test = useAction(() => api.post<TestResult>('/api/settings/alerts/test'), { invalidate: [] });
  const resultOk = !!result && result.push.failed === 0 && result.webhook !== 'error';
  return (
    <div className="mt-6 space-y-5 border-t border-line/60 pt-6">
      <Toggle
        label={t('settings.notify_toggle')}
        checked={enabled}
        onChange={(v) => {
          setEnabled(v);
          save.mutate({ enabled: v });
        }}
      />
      <div className={fieldWidth}>
        <Field label={t('settings.notify_threshold')} hint={t('settings.notify_threshold_hint')}>
          <input className={inputClass} type="number" min={5} max={50} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        </Field>
      </div>
      <div className={fieldWidth}>
        <Field label={t('settings.notify_webhook')} hint={t('settings.notify_webhook_hint')}>
          <input className={inputClass} type="url" placeholder="https://ntfy.sh/…" value={webhook} onChange={(e) => setWebhook(e.target.value)} />
        </Field>
      </div>
      {result && (
        <p className={`flex items-center gap-2 text-sm font-medium ${resultOk ? 'text-leaf' : 'text-red-600'}`}>
          {resultOk ? <CheckCircle2 className="size-4 shrink-0" /> : <XCircle className="size-4 shrink-0" />}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {t('settings.notify_test_result', { sent: result.push.sent, failed: result.push.failed, webhook: t(`settings.notify_webhook_${result.webhook}` as MsgKey) })}
          </span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" loading={save.isPending} onClick={() => save.mutate({ threshold: Number(threshold), webhook: webhook.trim() })}>
          {t('common.save')}
        </Button>
        <Button loading={test.isPending} onClick={() => test.mutate(undefined, { onSuccess: setResult })}>
          {t('settings.notify_test')}
        </Button>
      </div>
    </div>
  );
}

export function NotificationSettings() {
  const { t } = useI18n();
  const admin = useIsAdmin();
  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold">{t('settings.notifications')}</h2>
      <p className="mt-1 text-sm text-muted">{t('settings.push_hint')}</p>
      <div className="mt-5">
        <PushBlock />
      </div>
      {admin && <AlertFields />}
    </Card>
  );
}
