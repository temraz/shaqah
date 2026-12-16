import { Languages } from 'lucide-react';
import { setLang, useT } from '@/i18n';

/** EN ⇄ AR switch; the whole layout flips direction. */
export function LanguageButton({ className }: { className?: string }) {
  const { ar } = useT();
  return (
    <button
      type="button"
      onClick={() => setLang(ar ? 'en' : 'ar')}
      className={className ?? 'inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-body font-semibold text-ink hover:bg-surface-alt'}
      aria-label={ar ? 'Switch to English' : 'التحويل للعربية'}
    >
      <Languages className="h-5 w-5" aria-hidden />
      <span lang={ar ? 'en' : 'ar'}>{ar ? 'English' : 'العربية'}</span>
    </button>
  );
}
