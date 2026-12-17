import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../i18n';
import { formatLocale } from '../lib/format';
import { TimeField } from './TimeField';
import { IconButton, Modal, cx, inputClass } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** A phone or tablet: its own date and time wheels are the best picker there. */
const touch = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/**
 * A local date and time, as milliseconds. On a phone, the phone's own picker (datetime-local);
 * on a computer, our own calendar and time dial instead of the browser's.
 */
export function DateTimeField({ value, onChange, min, max }: { value: number; onChange: (ms: number) => void; min?: number; max?: number }) {
  const [native] = useState(touch);
  const d = new Date(value);
  const input = (ms: number) => {
    const x = new Date(ms);
    return `${dayKey(x)}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
  };
  if (native)
    return (
      <input
        type="datetime-local"
        className={inputClass}
        value={input(value)}
        min={min != null ? input(min) : undefined}
        max={max != null ? input(max) : undefined}
        onChange={(e) => e.target.value && onChange(new Date(e.target.value).getTime())}
      />
    );
  return (
    <div className="flex gap-2">
      <DateField
        value={value}
        min={min}
        max={max}
        onChange={(day) => {
          const next = new Date(day);
          next.setHours(d.getHours(), d.getMinutes(), 0, 0);
          onChange(next.getTime());
        }}
      />
      <TimeField
        className="w-28 shrink-0"
        value={`${pad(d.getHours())}:${pad(d.getMinutes())}`}
        onChange={(v) => {
          const [h, m] = v.split(':').map(Number);
          const next = new Date(value);
          next.setHours(h, m, 0, 0);
          onChange(next.getTime());
        }}
      />
    </div>
  );
}

/** A day, picked from a month calendar in a dialog. `onChange` gets that day's midnight. */
function DateField({ value, onChange, min, max }: { value: number; onChange: (ms: number) => void; min?: number; max?: number }) {
  const { t } = useI18n();
  const lang = formatLocale();
  const [open, setOpen] = useState(false);
  const label = new Date(value).toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx(inputClass, 'flex min-w-0 flex-1 items-center justify-between gap-2 text-left')}>
        <span className="truncate">{label}</span>
        <CalendarDays className="size-4 shrink-0 text-muted" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('picker.date')} wide="sm">
        {open && (
          <Calendar
            value={value}
            min={min}
            max={max}
            onPick={(ms) => {
              onChange(ms);
              setOpen(false);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function Calendar({ value, onPick, min, max }: { value: number; onPick: (ms: number) => void; min?: number; max?: number }) {
  const { t } = useI18n();
  const lang = formatLocale();
  const [month, setMonth] = useState(() => {
    const d = new Date(value);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const lo = min != null ? startOfDay(min) : -Infinity;
  const hi = max != null ? startOfDay(max) : Infinity;
  const today = dayKey(new Date());
  const picked = dayKey(new Date(value));
  // Weeks start on Monday; the grid begins on the Monday on or before the 1st.
  const first = new Date(month);
  first.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
  const weeks = days[35].getMonth() === month.getMonth() ? 6 : 5;
  const weekdays = days.slice(0, 7).map((d) => d.toLocaleDateString(lang, { weekday: 'narrow' }));
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const canBack = new Date(month.getFullYear(), month.getMonth(), 0).getTime() >= lo;
  const canNext = new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime() <= hi;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <IconButton onClick={() => shift(-1)} disabled={!canBack} aria-label={t('picker.prev_month')}>
          <ChevronLeft className="size-5" />
        </IconButton>
        <p className="text-sm font-bold capitalize">{month.toLocaleDateString(lang, { month: 'long', year: 'numeric' })}</p>
        <IconButton onClick={() => shift(1)} disabled={!canNext} aria-label={t('picker.next_month')}>
          <ChevronRight className="size-5" />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdays.map((w, i) => (
          <span key={i} className="py-1 text-xs font-semibold text-muted uppercase">
            {w}
          </span>
        ))}
        {days.slice(0, weeks * 7).map((d) => {
          const key = dayKey(d);
          const out = d.getTime() < lo || d.getTime() > hi;
          const other = d.getMonth() !== month.getMonth();
          return (
            <button
              key={key}
              type="button"
              disabled={out}
              aria-pressed={key === picked}
              onClick={() => onPick(d.getTime())}
              className={cx(
                'mx-auto flex size-10 items-center justify-center rounded-full text-sm tabular-nums transition',
                key === picked ? 'bg-ink font-bold text-surface' : 'hover:bg-surface-2',
                key === today && key !== picked && 'font-bold ring-1 ring-accent',
                (other || out) && key !== picked && 'text-muted',
                out && 'cursor-not-allowed opacity-40 hover:bg-transparent',
              )}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
