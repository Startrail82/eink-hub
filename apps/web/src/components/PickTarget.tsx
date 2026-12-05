import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCollections } from '../lib/hooks';
import type { Collection } from '../lib/api';

/**
 * The hand-picked collection a source is being browsed for (`?target=ID`). Set when you press
 * "Add from a source" in a collection: the pictures you pick then go straight into it.
 */
export function useTarget(): Collection | undefined {
  const [params] = useSearchParams();
  const id = Number(params.get('target')) || null;
  return useCollections().data?.find((c) => c.id === id && c.type === 'manual');
}

/** Tells which collection the picked pictures go into, with a way back to it. */
export function TargetBanner() {
  const { t } = useI18n();
  const target = useTarget();
  if (!target) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent/10 px-4 py-3 text-sm">
      <span className="font-semibold">{t('sources.adding_to', { name: target.name })}</span>
      <Link to={`/collections?album=${target.id}`} className="inline-flex items-center gap-1.5 font-semibold text-accent">
        <ArrowLeft className="size-4" /> {t('sources.back_to', { name: target.name })}
      </Link>
    </div>
  );
}
