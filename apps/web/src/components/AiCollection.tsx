import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { api, type AiCollectionConfig, type AiSource, type Collection } from '../lib/api';
import { useAction, useFrames, useSettings } from '../lib/hooks';
import { DEFAULT_PANEL, panelKey, panelOptions } from '../lib/panels';
import { useI18n, type MsgKey } from '../i18n';
import { Button, Field, Modal, Segmented, cx, inputClass } from './ui';
import { Select } from './Select';

const DEFAULT_KEEP = 20;

/** A group of placeholders, shown as one fold-out list. */
interface TagGroup {
  title: MsgKey;
  tags: string[];
}

const PICK_TAGS: TagGroup = { title: 'ai.tags_pick', tags: ['pick'] };
const FEED_TAGS: TagGroup = { title: 'ai.tags_feed', tags: ['title', 'description'] };
const TIME_TAGS: TagGroup = { title: 'ai.tags_time', tags: ['date', 'time', 'season'] };
/** Where the Canvas is and its weather when the picture is made (see the server's lib/weather/prompt). */
const WEATHER_TAGS: TagGroup = { title: 'ai.tags_weather', tags: ['place', 'condition', 'temperature', 'daypart', 'sunrise', 'sunset'] };

/** Placeholders each source fills in (see the server's lib/ai/sources). */
const TAGS: Record<AiSource, TagGroup[]> = {
  prompt: [PICK_TAGS, TIME_TAGS, WEATHER_TAGS],
  rss: [PICK_TAGS, FEED_TAGS, TIME_TAGS, WEATHER_TAGS],
};

/** How a placeholder is written: the random choice needs its options. */
const tagText = (tag: string) => (tag === 'pick' ? '{pick: … | …}' : `{${tag}}`);

/** What each placeholder becomes, shown next to it. */
const TAG_HINT: Record<string, MsgKey> = {
  pick: 'ai.pick_hint',
  date: 'ai.tag_date',
  time: 'ai.tag_time',
  season: 'ai.tag_season',
  place: 'ai.tag_place',
  condition: 'ai.tag_condition',
  temperature: 'ai.tag_temperature',
  daypart: 'ai.tag_daypart',
  sunrise: 'ai.tag_sunrise',
  sunset: 'ai.tag_sunset',
  title: 'ai.tag_title',
  description: 'ai.tag_description',
};

/**
 * The placeholders with what each one becomes, in fold-out groups so the list stays short;
 * click one to add it to the prompt.
 */
function TagGroups({ groups, onPick }: { groups: TagGroup[]; onPick: (tag: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="mt-2 space-y-2">
      {groups.map((g) => (
        <details key={g.title} className="group rounded-2xl bg-surface-2/60 px-4 py-2.5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs font-semibold text-ink-2">
            <span className="min-w-0">
              {t(g.title)}
              <span className="ml-2 font-mono font-normal text-muted">{g.tags.map(tagText).join(' ')}</span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted transition group-open:rotate-180" />
          </summary>
          <TagChips tags={g.tags} onPick={onPick} />
        </details>
      ))}
    </div>
  );
}

/** A placeholder to click, with what it becomes next to it; also used for the ComfyUI workflow in Settings. */
export function TagChip({ text, hint, title, onPick }: { text: string; hint: string; title: string; onPick: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <button
        type="button"
        title={title}
        className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 font-mono text-xs text-ink-2 transition hover:bg-accent/10 hover:text-accent"
        onClick={onPick}
      >
        {text}
      </button>
      {hint}
    </li>
  );
}

/** The placeholders of one group with what each one becomes. */
function TagChips({ tags, onPick }: { tags: string[]; onPick: (tag: string) => void }) {
  const { t } = useI18n();
  return (
    <ul className="mt-2.5 space-y-1.5">
      {tags.map((tag) => (
        <TagChip key={tag} text={tagText(tag)} hint={t(TAG_HINT[tag])} title={t('ai.tag_insert')} onPick={() => onPick(tag === 'pick' ? '{pick: one | two | three}' : `{${tag}}`)} />
      ))}
    </ul>
  );
}

function configOf(c?: Collection): AiCollectionConfig {
  const raw = (c?.config ?? {}) as Partial<AiCollectionConfig>;
  return {
    source: raw.source ?? 'prompt',
    prompt: raw.prompt ?? '',
    negative: raw.negative ?? '',
    feedUrl: raw.feedUrl ?? '',
    keep: raw.keep ?? DEFAULT_KEEP,
    panel: raw.panel ?? null,
    orientation: raw.orientation === 'landscape' ? 'landscape' : 'portrait',
    hoursAhead: Math.min(47, Math.max(0, Math.round(Number(raw.hoursAhead) || 0))),
  };
}

/** Create an AI collection, or change the settings of an existing one, in a dialog. */
export function AiCollectionDialog({ open, onClose, collection, onCreated }: { open: boolean; onClose: () => void; collection?: Collection; onCreated?: (c: Collection) => void }) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={collection ? t('ai.collection_edit') : t('library.new_ai')}>
      <AiCollectionForm
        active={open}
        collection={collection}
        onSaved={(c) => {
          if (!collection) onCreated?.(c);
          onClose();
        }}
      />
    </Modal>
  );
}

/**
 * The settings of an AI collection: what to draw, for which panel, how many to keep. A new collection
 * when `collection` is not given. `active` restarts the form (a dialog that opens again).
 */
export function AiCollectionForm({ active = true, collection, onSaved }: { active?: boolean; collection?: Collection; onSaved: (c: Collection) => void }) {
  const { t } = useI18n();
  const open = active;
  const settings = useSettings();
  const frames = useFrames();
  const [name, setName] = useState('');
  const [cfg, setCfg] = useState<AiCollectionConfig>(configOf());
  const [keep, setKeep] = useState(String(DEFAULT_KEEP));

  useEffect(() => {
    if (!open) return;
    const c = configOf(collection);
    // Nothing chosen yet (new, or made before this setting existed): start from the first Canvas showing it, else any Canvas.
    if (!c.panel) {
      const first = frames.data?.find((f) => f.assignment?.collectionId === collection?.id) ?? (collection ? undefined : frames.data?.[0]);
      c.panel = first ? panelKey(first) : DEFAULT_PANEL;
      if (first) c.orientation = first.orientation;
    }
    setName(collection?.name ?? '');
    setCfg(c);
    caret.current = null;
    setKeep(String(c.keep));
  }, [open, collection, frames.data]);

  const promptRef = useRef<HTMLTextAreaElement>(null);
  /** Where the cursor was in the prompt; clicking a tag takes the focus away. Null: at the end. */
  const caret = useRef<{ start: number; end: number } | null>(null);
  /** Put a placeholder where the cursor is (or at the end), with a space around it when needed. */
  const insertTag = (tag: string) => {
    const at = caret.current;
    setCfg((c) => {
      const text = c.prompt;
      const start = Math.min(at?.start ?? text.length, text.length);
      const end = Math.min(at?.end ?? start, text.length);
      const before = text.slice(0, start);
      const after = text.slice(end);
      const piece = `${before && !/\s$/.test(before) ? ' ' : ''}${tag}${after && !/^\s/.test(after) ? ' ' : ''}`;
      const pos = before.length + piece.length;
      caret.current = { start: pos, end: pos };
      return { ...c, prompt: before + piece + after };
    });
    requestAnimationFrame(() => {
      const el = promptRef.current;
      const pos = caret.current?.start;
      if (!el || pos === undefined) return;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };
  const set = <K extends keyof AiCollectionConfig>(k: K, v: AiCollectionConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const config = (): AiCollectionConfig => ({ ...cfg, keep: Math.max(0, Math.floor(Number(keep) || 0)) });

  const save = useAction(
    () =>
      collection
        ? api.patch<Collection>(`/api/collections/${collection.id}`, { name: name.trim(), config: config() })
        : api.post<Collection>('/api/collections', { name: name.trim(), type: 'ai', config: config() }),
    { success: t(collection ? 'ai.saved' : 'library.created'), invalidate: [['collections']] },
  );

  const complete =
    !!name.trim() &&
    (cfg.source === 'prompt' ? !!cfg.prompt.trim() : /^https?:\/\//i.test(cfg.feedUrl.trim()));
  const hint: Record<AiSource, MsgKey> = { prompt: 'ai.prompt_hint_prompt', rss: 'ai.prompt_hint_rss' };
  // The hours ahead only matter once the prompt uses the date, the time or the weather ({place} and the feed do not move).
  const usesTime = [...TIME_TAGS.tags, ...WEATHER_TAGS.tags].some((tag) => tag !== 'place' && cfg.prompt.includes(`{${tag}}`));

  return (
    <>
      <div className="space-y-4">
        {settings.data && !settings.data.aiConfigured && <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{t('ai.setup_needed')}</p>}
        <Field label={t('common.name')}>
          <input className={inputClass} autoFocus={!collection} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('library.name_placeholder')} />
        </Field>
        <Field label={t('ai.source')} group>
          <Segmented
            fill
            value={cfg.source}
            onChange={(v) => set('source', v)}
            options={[
              { value: 'prompt', label: t('ai.source_prompt') },
              { value: 'rss', label: t('ai.source_rss') },
            ]}
          />
        </Field>
        {cfg.source === 'rss' && (
          <Field label={t('ai.feed_url')} hint={t('ai.feed_hint')} hintFirst>
            <input className={inputClass} placeholder="https://example.org/feed.xml" value={cfg.feedUrl} onChange={(e) => set('feedUrl', e.target.value)} />
          </Field>
        )}
        <Field label={t('ai.prompt')} hint={t(hint[cfg.source])} hintFirst group>
          <textarea
            ref={promptRef}
            aria-label={t('ai.prompt')}
            className={`${inputClass} h-28 resize-y py-3`}
            value={cfg.prompt}
            onChange={(e) => set('prompt', e.target.value)}
            // Remember where the cursor is, since clicking a tag takes the focus away.
            onSelect={(e) => (caret.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })}
          />
          <TagGroups groups={TAGS[cfg.source]} onPick={insertTag} />
          {usesTime && (
            <label className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-surface-2/60 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-ink-2">{t('ai.hours_ahead')}</span>
                <span className="block text-[11px] leading-snug text-muted">{t('ai.hours_ahead_hint')}</span>
              </span>
              <input
                type="number"
                min={0}
                max={47}
                step={1}
                inputMode="numeric"
                aria-label={t('ai.hours_ahead')}
                className={cx(inputClass, 'w-20! shrink-0 text-center')}
                value={cfg.hoursAhead}
                onChange={(e) => set('hoursAhead', Math.min(47, Math.max(0, Math.round(Number(e.target.value) || 0))))}
              />
            </label>
          )}
        </Field>
        {settings.data?.aiProvider === 'comfyui' && (
          <Field label={t('ai.negative')} hint={t('ai.negative_hint')}>
            <textarea className={`${inputClass} h-20 resize-y py-3`} value={cfg.negative} onChange={(e) => set('negative', e.target.value)} />
          </Field>
        )}
        <Field label={t('ai.panel')} hint={t('ai.panel_hint')} hintFirst group>
          <div className="space-y-3">
            <Select aria-label={t('ai.panel')} value={cfg.panel ?? DEFAULT_PANEL} onChange={(v) => set('panel', String(v))} options={panelOptions(frames.data)} />
            <Segmented
              fill
              value={cfg.orientation}
              onChange={(v) => set('orientation', v)}
              options={[
                { value: 'portrait', label: t('canvasSettings.portrait') },
                { value: 'landscape', label: t('canvasSettings.landscape') },
              ]}
            />
          </div>
        </Field>
        <Field label={t('common.keep')} hint={t('common.keep_hint')} hintFirst>
          <input className={inputClass} type="number" min={0} step={1} value={keep} onChange={(e) => setKeep(e.target.value)} />
        </Field>
      </div>
      <Button
        variant="primary"
        className="mt-5 w-full"
        disabled={!complete}
        loading={save.isPending}
        onClick={() =>
          save.mutate(undefined, { onSuccess: onSaved })
        }
      >
        {collection ? t('common.save') : t('common.create')}
      </Button>
    </>
  );
}
