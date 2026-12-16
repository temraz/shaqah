import { useT } from '@/i18n';
import { cx } from '@/lib/cx';

/** The Shaqah wordmark (public/brand). `light` is the white version for dark backgrounds. */
export function Logo({ className, light }: { className?: string; light?: boolean }) {
  const { t } = useT();
  return <img src={light ? '/brand/wordmark-white.png' : '/brand/wordmark.png'} alt={t('Shaqah')} className={cx('h-10 w-auto select-none', className)} draggable={false} />;
}
