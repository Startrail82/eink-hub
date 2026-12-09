import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, X } from 'lucide-react';
import { useI18n } from '../i18n';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  icon,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode }) {
  const styles: Record<Variant, string> = {
    primary: 'bg-ink text-paper hover:opacity-90',
    accent: 'bg-accent text-white hover:opacity-90',
    // line/50 rather than surface-2: on white, surface-2 is too close to show the hover.
    secondary: 'bg-surface text-ink border border-line hover:bg-line/50',
    ghost: 'text-ink-2 hover:bg-surface-2',
    danger: 'bg-surface text-red-600 border border-line hover:bg-red-50 dark:hover:bg-red-950/30',
  };
  const sizes = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-[15px] gap-2' };
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center rounded-full font-semibold transition disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap',
        styles[variant],
        sizes[size],
        className,
      )}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function IconButton({ className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cx('inline-flex size-9 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 disabled:opacity-40', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-3xl bg-surface shadow-soft border border-line/60', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    // Phone: the action always goes under the subtitle; wider: on the right of the title. A long
    // title wraps in its own column and never pushes the buttons onto separate lines.
    <div className="mb-5 flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 max-w-full sm:flex-1">
        <h1 className="text-[28px] font-bold tracking-tight leading-tight break-words">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-5 animate-spin text-muted', className)} />;
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-line px-6 py-16 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-surface-2 text-muted">{icon}</div>
      <h3 className="font-semibold">{title}</h3>
      {children && <div className="mt-2 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Pill({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: 'neutral' | 'ok' | 'warn' | 'accent';
  className?: string;
  children: ReactNode;
}) {
  const tones = {
    neutral: 'bg-surface-2 text-ink-2',
    ok: 'bg-leaf-soft text-leaf',
    warn: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
    accent: 'bg-accent-soft text-accent',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>{children}</span>;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  fill,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
  /** Stretch to the container and share the width equally (never overflows). */
  fill?: boolean;
}) {
  return (
    <div className={cx('rounded-full bg-surface-2 p-1 border border-line/60', fill ? 'flex w-full' : 'inline-flex', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-full py-1.5 text-[13px] font-semibold transition whitespace-nowrap',
            fill ? 'min-w-0 flex-1 truncate px-2' : 'px-3.5',
            value === o.value ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Pills that switch on and off independently, styled like Segmented. Leaving them all off is
 * a valid choice, so there is no "none" option.
 */
export function Chips<T extends string>({
  options,
  className,
}: {
  options: { value: T; label: ReactNode; on: boolean; onChange: (v: boolean) => void }[];
  className?: string;
}) {
  return (
    // Equal widths while the labels fit; a chip never shrinks below its label, so they wrap
    // onto another row instead (long translations, narrow dialogs).
    <div className={cx('flex w-full flex-wrap gap-1.5 rounded-[20px] border border-line/60 bg-surface-2 p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.on}
          onClick={() => o.onChange(!o.on)}
          className={cx(
            'relative min-w-fit flex-1 rounded-full px-7 py-1.5 text-center text-[13px] font-semibold whitespace-nowrap transition',
            o.on ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink',
          )}
        >
          {/* Out of the flow, so the label stays put when the tick appears. */}
          {o.on && <Check className="absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** `group` renders a <div> instead of a <label>, for controls made of several buttons. */
export function Field({
  label,
  hint,
  children,
  group,
  hintFirst,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  group?: boolean;
  /** Show the hint under the label, before the input, for hints you should read before filling it in. */
  hintFirst?: boolean;
}) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className="block min-w-0">
      <span className={cx('block text-[13px] font-semibold text-ink-2', hint && hintFirst ? 'mb-0.5' : 'mb-1.5')}>{label}</span>
      {hint && hintFirst && <span className="mb-2 block text-xs text-muted">{hint}</span>}
      {children}
      {hint && !hintFirst && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </Tag>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  nested,
  icon,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  /** A sub-option of the toggle above it: indented, with smaller text. */
  nested?: boolean;
  /** Shown before the label, e.g. to say what the switch does at a glance. */
  icon?: ReactNode;
}) {
  return (
    <label className={cx('flex items-center justify-between gap-3', nested && '-mt-1 ml-1 border-l-2 border-line pl-4')}>
      <span className="min-w-0">
        <span className={cx('flex items-center gap-1.5 font-semibold text-ink-2', nested ? 'text-xs' : 'text-[13px]')}>
          {icon}
          {label}
        </span>
        {hint && <span className={cx('block text-muted', nested ? 'text-[11px] leading-snug' : 'text-xs')}>{hint}</span>}
      </span>
      <input type="checkbox" className={cx('shrink-0 accent-[var(--ink)]', nested ? 'size-4' : 'size-5')} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** One width for settings fields on wider screens (full width on a phone), so a form reads as one column. */
export const fieldWidth = 'sm:max-w-md';

export const inputClass =
  'w-full h-11 rounded-2xl border border-line bg-surface-2 px-4 text-sm outline-none transition focus:border-ink/40 focus:bg-surface placeholder:text-muted';

/** Open dialogs and menus, innermost last: Escape closes only the top one. */
export const openLayers: symbol[] = [];

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** `true`: room for a cropper (4xl); `'md'`: a form next to a small preview (3xl, so long translations fit); `'sm'`: a picker. */
  wide?: boolean | 'md' | 'sm';
}) {
  const { t } = useI18n();
  const sheet = useSheetDrag(onClose);
  // Read through a ref: callers pass a new onClose on every render, and re-registering would
  // move this dialog above a menu or picker opened inside it.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const id = Symbol();
    openLayers.push(id);
    // Only the topmost dialog or menu answers Escape (a picker opened from inside a sheet).
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openLayers.at(-1) === id && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openLayers.splice(openLayers.indexOf(id), 1);
    };
  }, [open]);
  if (!open) return null;
  // In a portal so a dialog opened from inside another one (a picker in a sheet) is never clipped by it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        className={cx(
          'flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-lift sm:rounded-[28px]',
          wide === 'md' ? 'sm:max-w-3xl' : wide === 'sm' ? 'sm:max-w-sm' : wide ? 'sm:max-w-4xl' : 'sm:max-w-lg',
        )}
        style={sheet.style}
        onClick={(e) => e.stopPropagation()}
      >
        {/* On a phone it is a bottom sheet: drag the top (handle or title) down to close it. */}
        <div className="touch-none select-none sm:touch-auto sm:select-auto" {...sheet.handlers}>
          <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden>
            <span className="h-1.5 w-10 rounded-full bg-line" />
          </div>
          <div className="flex items-center justify-between px-6 pt-3 pb-3 sm:pt-5">
            <h2 className="text-lg font-bold">{title}</h2>
            <IconButton onClick={onClose} onPointerDown={(e) => e.stopPropagation()} aria-label={t('common.close')}>
              <X className="size-5" />
            </IconButton>
          </div>
        </div>
        <div className="min-w-0 overflow-y-auto overflow-x-hidden px-6 pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Swipe-down-to-close for bottom sheets (phone layout only). */
function useSheetDrag(onClose: () => void) {
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ y: number; t: number } | null>(null);
  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (window.matchMedia('(min-width: 640px)').matches) return;
      start.current = { y: e.clientY, t: e.timeStamp };
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (start.current) setDy(Math.max(0, e.clientY - start.current.y));
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      const s = start.current;
      if (!s) return;
      start.current = null;
      setDragging(false);
      const moved = Math.max(0, e.clientY - s.y);
      // Far enough, or a quick flick.
      if (moved > 120 || (moved > 30 && moved / Math.max(1, e.timeStamp - s.t) > 0.6)) {
        setDy(window.innerHeight);
        setTimeout(() => {
          setDy(0);
          onClose();
        }, 180);
      } else setDy(0);
    },
    onPointerCancel: () => {
      start.current = null;
      setDragging(false);
      setDy(0);
    },
  };
  const style = { transform: dy ? `translateY(${dy}px)` : undefined, transition: dragging ? 'none' : 'transform 180ms ease-out' };
  return { handlers, style };
}

// --- Confirm --------------------------------------------------------------------------------
export interface ConfirmOptions {
  /** Short heading: the action, e.g. "Delete". Also the confirm button's label. */
  title: string;
  /** The question or what will happen. */
  message: string;
  /** Red confirm button for destructive actions (default). */
  danger?: boolean;
}
type Ask = ConfirmOptions & { resolve: (ok: boolean) => void };
const ConfirmCtx = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);

/** In-app replacement for window.confirm(): `if (await confirm({ title, message })) …`. */
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [ask, setAsk] = useState<Ask | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setAsk({ ...o, resolve })), []);
  const answer = useCallback(
    (ok: boolean) => {
      ask?.resolve(ok);
      setAsk(null);
    },
    [ask],
  );
  const cancel = useCallback(() => answer(false), [answer]);
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal open={!!ask} onClose={cancel} title={ask?.title ?? ''}>
        {ask && (
          <>
            <p className="text-sm text-ink-2">{ask.message}</p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button onClick={cancel}>{t('common.cancel')}</Button>
              <Button variant={ask.danger === false ? 'primary' : 'danger'} autoFocus onClick={() => answer(true)}>
                {ask.title}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </ConfirmCtx.Provider>
  );
}

// --- Toasts ---------------------------------------------------------------------------------
type Toast = { id: number; text: string; tone: 'ok' | 'error' | 'info' };
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              'pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-sm font-medium shadow-lift',
              t.tone === 'error' ? 'bg-red-600 text-white' : 'bg-ink text-paper',
            )}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/** A choice shown as a card, one of a `role="radiogroup"` (the Canvas brand, the source of a collection). */
/** A choice among a few, as a card with an icon. `square`: as wide as tall, for a grid of many. */
export function OptionCard({ selected, onSelect, icon, title, hint, muted, disabled, square }: { selected: boolean; onSelect: () => void; icon: ReactNode; title: string; hint: string; muted?: boolean; disabled?: boolean; square?: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cx(
        'flex flex-col items-center justify-center gap-1.5 rounded-3xl border-2 text-center transition',
        square ? 'aspect-square overflow-hidden p-3' : 'min-h-28 p-4',
        selected ? 'border-ink bg-surface-2' : 'border-line enabled:hover:border-ink/30 enabled:hover:bg-surface-2/60',
        (muted || disabled) && !selected && 'opacity-60',
        disabled && 'cursor-not-allowed',
      )}
    >
      <span className={selected ? 'text-ink' : 'text-muted'}>{icon}</span>
      <span className={cx('text-sm font-bold', square && 'line-clamp-2')}>{title}</span>
      <span className={cx('text-xs text-muted', square && 'line-clamp-3')}>{hint}</span>
    </button>
  );
}

/**
 * Scroll a dialog so that `step` starts at its top (the separator under the cards that chose it).
 * `onlyUp`: only when the step starts above what is shown (the view under it was swapped).
 */
export function scrollToStep(step: HTMLElement | null | undefined, onlyUp = false) {
  const scroller = step?.closest<HTMLElement>('.overflow-y-auto');
  if (!step || !scroller) return;
  const above = step.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  if (above < 0 || !onlyUp) scroller.scrollTop += above;
}

/**
 * Opening or leaving an album or a collection swaps the whole grid, which would leave the dialog
 * scrolled somewhere else: go back to the start of the step (`data-source-step`) instead, following it while it loads.
 */
export function useStayInStep(key: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // To the top of the step, not only when it is above: without room kept below, the swap may have left it lower.
    return followStep(ref.current?.closest<HTMLElement>('[data-source-step]'), ref.current);
  }, [key]);
  return ref;
}

/**
 * Scroll `step` up to the top of its dialog, and keep doing so while `growing` (the step, or a part
 * of it that is loading) gets taller: a step too short to get there at first gets there once it has
 * loaded, with no empty room kept below it. Stops after a moment, or as soon as you scroll yourself.
 * Returns the cleanup, for an effect.
 */
export function followStep(step: HTMLElement | null | undefined, growing: HTMLElement | null | undefined = step, onlyUp = false): () => void {
  if (!step) return () => {};
  scrollToStep(step, onlyUp);
  const scroller = step.closest<HTMLElement>('.overflow-y-auto');
  const grow = new ResizeObserver(() => scrollToStep(step, onlyUp));
  if (growing) grow.observe(growing);
  const stop = () => {
    grow.disconnect();
    scroller?.removeEventListener('wheel', stop);
    scroller?.removeEventListener('touchmove', stop);
  };
  const timer = setTimeout(stop, 2000);
  scroller?.addEventListener('wheel', stop, { passive: true });
  scroller?.addEventListener('touchmove', stop, { passive: true });
  return () => {
    clearTimeout(timer);
    stop();
  };
}
