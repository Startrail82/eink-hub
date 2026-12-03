import type { ReactNode } from 'react';
import { Download, RefreshCw, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n';
import { Button, cx, inputClass } from './ui';

/**
 * The bar above both views of the Logs page: their own filters, then search, refresh, download
 * and clear, so the two look and work alike.
 */
export function LogToolbar({
  filters,
  q,
  onQ,
  onRefresh,
  refreshing,
  onDownload,
  onClear,
  clearing,
}: {
  filters: ReactNode;
  q: string;
  onQ: (q: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onDownload: () => void;
  /** Left out when there is nothing to clear. */
  onClear?: () => void;
  clearing?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {filters}
      {/* Phones: while searching, the field takes the whole row and the buttons slide away; they come
          back on blur. Wider screens: the wrapper dissolves (contents) and nothing moves. */}
      <div className="flex w-full items-center sm:contents">
        <input className={cx(inputClass, 'peer min-w-0 flex-1 sm:min-w-48 sm:max-w-xs')} placeholder={t('logs.search')} value={q} onChange={(e) => onQ(e.target.value)} />
        <div className="ml-2 flex max-w-96 shrink-0 items-center gap-1 overflow-hidden transition-all duration-300 ease-out motion-reduce:transition-none max-sm:peer-focus:ml-0 max-sm:peer-focus:max-w-0 max-sm:peer-focus:opacity-0 sm:contents">
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" />} loading={refreshing} onClick={onRefresh} title={t('detail.refresh')}>
            <span className="max-sm:sr-only">{t('detail.refresh')}</span>
          </Button>
          <Button size="sm" variant="ghost" icon={<Download className="size-4" />} onClick={onDownload} title={t('logs.download')}>
            <span className="max-sm:sr-only">{t('logs.download')}</span>
          </Button>
          {onClear && (
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} loading={clearing} onClick={onClear} title={t('logs.clear')}>
              <span className="max-sm:sr-only">{t('logs.clear')}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
