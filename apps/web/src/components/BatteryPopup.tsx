import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFrames, useSettings } from '../lib/hooks';
import { useI18n } from '../i18n';
import { Battery } from '../pages/Frames';
import { Button, Modal } from './ui';

const KEY = 'batteryPopupSeen';

function readSeen(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** On entry: lists Canvases whose battery crossed the alert threshold since the last "Got it". */
export function BatteryPopup() {
  const { t } = useI18n();
  const settings = useSettings();
  const frames = useFrames();
  const [seen, setSeen] = useState(readSeen);
  if (!settings.data?.batteryAlerts) return null;
  const low = (frames.data ?? []).filter((f) => f.batteryLowSince != null && f.battery != null && f.battery <= settings.data.batteryAlertThreshold && seen[f.id] !== f.batteryLowSince);
  const close = () => {
    const next = { ...seen };
    for (const f of low) next[f.id] = f.batteryLowSince!;
    setSeen(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  };
  return (
    <Modal open={low.length > 0} onClose={close} title={t('battery.popup_title')} wide="sm">
      <p className="mb-4 text-sm text-muted">{t('battery.popup_body')}</p>
      <ul className="space-y-2">
        {low.map((f) => (
          <li key={f.id}>
            <Link to={`/frames/${f.id}`} onClick={close} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm font-semibold transition hover:bg-surface-2/70">
              <span className="min-w-0 truncate">{f.name}</span>
              <Battery value={f.battery} threshold={settings.data?.batteryAlertThreshold} />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-end">
        <Button onClick={close}>{t('battery.popup_ok')}</Button>
      </div>
    </Modal>
  );
}
