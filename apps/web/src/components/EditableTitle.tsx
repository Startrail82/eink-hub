import { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useI18n } from '../i18n';

/**
 * A page title that is its own name field (a collection, a Canvas, a schedule): click it to rename in
 * place. Enter or leaving the field saves, Escape cancels; an unchanged name changes nothing, and an
 * empty one too unless there is a `fallback`: what it is called with no name of its own (a schedule,
 * after its collection), shown in the empty field. `saving` is the name on its way to the server,
 * shown meanwhile.
 */
export function EditableTitle({
  value,
  saving,
  onSave,
  fallback,
  maxLength = 120,
}: {
  value: string;
  saving?: string;
  onSave: (name: string) => void;
  fallback?: string;
  maxLength?: number;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  // Escape closes the field; the blur that may follow must not save.
  const cancelled = useRef(false);
  const save = () => {
    if (cancelled.current || draft === null) return;
    const name = draft.trim();
    setDraft(null);
    if ((name || fallback !== undefined) && name !== (saving ?? value)) onSave(name);
  };
  if (draft !== null)
    return (
      // A textarea that grows with the text, so a long name wraps like the title instead of scrolling.
      <textarea
        autoFocus
        rows={1}
        aria-label={t('common.name')}
        placeholder={fallback}
        className="-mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-xl bg-surface-2 px-2 outline-none ring-2 ring-accent/40 placeholder:text-muted [field-sizing:content]"
        value={draft}
        maxLength={maxLength}
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))}
        onFocus={(e) => e.target.select()}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            cancelled.current = true;
            setDraft(null);
          }
        }}
      />
    );
  return (
    <button
      type="button"
      title={`${t('common.edit')} · ${t('common.name')}`}
      className="group -mx-2 cursor-text rounded-xl px-2 text-left transition hover:bg-surface-2"
      onClick={() => {
        cancelled.current = false;
        setDraft(saving ?? value);
      }}
    >
      {saving || (saving === '' && fallback) || value}
      {/* Says the name can be edited: on hover with a mouse, always on a touch screen (no hover there). */}
      <Pencil
        aria-hidden
        className="ml-2 inline size-[0.6em] align-baseline text-muted transition pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-visible:opacity-100"
      />
    </button>
  );
}
