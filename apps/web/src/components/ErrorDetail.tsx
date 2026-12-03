import { useI18n } from '../i18n';
import { cx } from './ui';

/** An outside service's technical text, folded under its translated message: for troubleshooting. */
export function ErrorDetail({ detail, className }: { detail?: string | null; className?: string }) {
  const { t } = useI18n();
  if (!detail) return null;
  return (
    <details className={cx('text-xs text-muted', className)}>
      <summary className="cursor-pointer select-none hover:text-ink">{t('logs.detail')}</summary>
      <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] [overflow-wrap:anywhere]">{detail}</pre>
    </details>
  );
}
