// Shown in place of a form's Next/Save/Submit buttons while files are uploading, so nothing is sent half-uploaded.
import { Loader2 } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';

export function UploadingNotice({ count, className }: { count?: number; className?: string }) {
  const { t } = useT();
  return (
    <div
      role="status"
      aria-live="polite"
      className={cx('flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-button bg-accent-soft px-4 text-body font-semibold text-accent-deep', className)}
    >
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      {count && count > 1 ? t('Uploading {n} files… please wait', { n: count }) : t('Uploading… please wait')}
    </div>
  );
}
