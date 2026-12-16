import { Component, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { translate, currentLang } from '@/i18n';

/** Shows a way back instead of a blank page if a screen crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    const t = (s: string) => translate(currentLang(), s);
    return (
      <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
        <AlertCircle className="h-10 w-10 text-danger" aria-hidden />
        <p className="text-title text-ink">{t('Something went wrong')}</p>
        <button type="button" onClick={() => window.location.reload()} className="min-h-control rounded-button bg-accent px-5 font-semibold text-white">
          {t('Try again')}
        </button>
      </div>
    );
  }
}
