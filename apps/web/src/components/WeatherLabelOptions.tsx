import { useQuery } from '@tanstack/react-query';
import { Fragment, type ReactNode } from 'react';
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from 'lucide-react';
import { api, type WeatherLabel, type WeatherLabelPreview } from '../lib/api';
import { useI18n } from '../i18n';
import { Toggle, cx, inputClass } from './ui';

/** The icons the server draws in the label (apps/server/src/imaging/icons.ts), by name. */
const ICONS: Record<string, LucideIcon> = {
  sun: Sun,
  moon: Moon,
  'cloud-sun': CloudSun,
  'cloud-moon': CloudMoon,
  cloud: Cloud,
  'cloud-fog': CloudFog,
  'cloud-drizzle': CloudDrizzle,
  'cloud-rain': CloudRain,
  'cloud-snow': CloudSnow,
  'cloud-lightning': CloudLightning,
};

/** The label text with its icon tokens (a name between two U+E000) drawn as the icons. */
function withIcons(text: string): ReactNode {
  return text.split(/\uE000([a-z-]+)\uE000/).map((piece, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{piece}</Fragment>;
    const Icon = ICONS[piece];
    return Icon ? <Icon key={i} aria-hidden className="mx-0.5 inline size-4 align-[-3px]" /> : null;
  });
}

export const DEFAULT_WEATHER_LABEL: WeatherLabel = { icon: true, highLow: true, rain: true, hours: 0 };

/**
 * What the weather part of the photo label shows, with the text a Canvas would get for it
 * right now (its own location, else the hub's).
 */
export function WeatherLabelOptions({ value, onChange, frameId }: { value: WeatherLabel; onChange: (v: WeatherLabel) => void; frameId?: number }) {
  const { t } = useI18n();
  const nothing = !value.icon && !value.highLow && !value.rain;
  const preview = useQuery({
    queryKey: ['weather', 'label', frameId, value],
    queryFn: () => api.post<WeatherLabelPreview>('/api/weather/label', { frameId, weather: value }),
    enabled: !!frameId && !nothing,
    staleTime: 60_000,
  });
  const d = preview.data;

  return (
    <div className="space-y-3">
      <Toggle nested label={t('assign.weather_icon')} hint={t('assign.weather_icon_hint')} checked={!!value.icon} onChange={(icon) => onChange({ ...value, icon })} />
      <Toggle nested label={t('assign.weather_high_low')} checked={value.highLow} onChange={(highLow) => onChange({ ...value, highLow })} />
      <Toggle nested label={t('assign.weather_rain')} checked={value.rain} onChange={(rain) => onChange({ ...value, rain })} />
      {/* Laid out like the nested toggles above it. */}
      <label className="-mt-1 ml-1 flex items-center justify-between gap-3 border-l-2 border-line pl-4">
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-ink-2">{t('assign.weather_hours')}</span>
          <span className="block text-[11px] leading-snug text-muted">{t('assign.weather_hours_hint')}</span>
        </span>
        <input
          type="number"
          min={0}
          max={47}
          step={1}
          inputMode="numeric"
          className={cx(inputClass, 'w-20! shrink-0 text-center')}
          value={value.hours}
          onChange={(e) => onChange({ ...value, hours: Math.min(47, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
        />
      </label>
      <p className="flex gap-2 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-2">
        <CloudSun className="mt-0.5 size-4 shrink-0 text-accent" />
        <span className="min-w-0">
          {nothing
            ? t('assign.weather_pick')
            : !frameId
              ? t('assign.weather_pick_canvas')
              : !d
                ? '…'
                : !d.place
                  ? t('assign.weather_no_location')
                  : d.text
                    ? withIcons(t('assign.weather_preview', { text: d.text }))
                    : (d.error ?? t('assign.weather_none'))}
        </span>
      </p>
    </div>
  );
}
