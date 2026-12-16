// Core building blocks, matching lib/widgets.dart (see docs/DESIGN_TOKENS.md).
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { AlertCircle, Info, Loader2, type LucideIcon } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';

// ── Button ──

type Variant = 'primary' | 'secondary' | 'dark' | 'soft' | 'danger' | 'text';
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover disabled:bg-track disabled:text-white',
  secondary: 'bg-card text-ink border border-border hover:bg-surface-alt disabled:text-hint',
  dark: 'bg-ink text-white hover:bg-ink-2 disabled:bg-track',
  soft: 'bg-tint text-tint-ink hover:bg-accent-soft disabled:text-hint',
  danger: 'bg-card text-danger border border-border hover:bg-danger-bg disabled:text-hint',
  text: 'text-accent hover:bg-accent-soft disabled:text-hint',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: LucideIcon;
  loading?: boolean;
  size?: 'lg' | 'md' | 'sm';
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', icon: Icon, loading, size = 'lg', block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  const sizes = { lg: 'min-h-control px-5 text-title', md: 'min-h-[44px] px-4 text-body font-semibold', sm: 'min-h-[36px] px-3 text-small font-semibold' };
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-button font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed',
        sizes[size],
        variants[variant],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : Icon && <Icon className="h-5 w-5 shrink-0" aria-hidden />}
      {children && <span className="truncate">{children}</span>}
    </button>
  );
});

/** A link styled as a button. */
export function ButtonLink({ variant = 'primary', icon: Icon, className, children, block, ...rest }: LinkProps & { variant?: Variant; icon?: LucideIcon; block?: boolean }) {
  return (
    <Link
      className={cx(
        'inline-flex min-h-control items-center justify-center gap-2 rounded-button px-5 text-title font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        variants[variant],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {Icon && <Icon className="h-5 w-5 shrink-0" aria-hidden />}
      <span className="truncate">{children}</span>
    </Link>
  );
}

export function IconButton({ icon: Icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('inline-flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-surface-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', className)}
      {...rest}
    >
      <Icon className="h-5 w-5" aria-hidden />
    </button>
  );
}

// ── Card ──

export function Card({ children, className, as: Tag = 'div', padding = true }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article' | 'li'; padding?: boolean }) {
  return <Tag className={cx('rounded-card bg-card', padding && 'p-4', className)}>{children}</Tag>;
}

/** A whole-card link (the app's tappable AppCard). */
export function CardLink({ to, children, className, state }: { to: string; children: ReactNode; className?: string; state?: unknown }) {
  return (
    <Link to={to} state={state} className={cx('block rounded-card bg-card p-4 transition-shadow hover:shadow-[0_0_0_2px_#E2EEF2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', className)}>
      {children}
    </Link>
  );
}

// ── Pill & Badge ──

export type Tone = 'success' | 'warn' | 'info' | 'neutral' | 'danger';
const tones: Record<Tone, string> = {
  success: 'bg-success-bg text-success',
  warn: 'bg-warning-bg text-warning',
  info: 'bg-accent-soft text-accent-deep',
  neutral: 'bg-bg text-muted',
  danger: 'bg-danger-bg text-danger',
};

export function Pill({ children, tone = 'neutral', icon: Icon, className }: { children: ReactNode; tone?: Tone; icon?: LucideIcon; className?: string }) {
  return (
    <span className={cx('inline-flex h-pill max-w-full items-center gap-1 rounded-full px-2.5 text-small font-medium', tones[tone], className)}>
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Small count bubble (unread messages, notifications). */
export function Badge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span className={cx('inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-bold leading-none text-white', className)}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

// ── Avatar ──

export function Avatar({ name, size = 40, className }: { name: string; size?: number; className?: string }) {
  const initials = (() => {
    const parts = name.trim().split(/\s+/).filter((p) => p && !p.endsWith('.'));
    return parts.length ? parts.slice(0, 2).map((p) => Array.from(p)[0].toUpperCase()).join('') : '?';
  })();
  return (
    <span
      aria-hidden
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent', className)}
      style={{ width: size, height: size, fontSize: size * 0.35 }}
    >
      {initials}
    </span>
  );
}

// ── Text helpers ──

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-center gap-3', className)}>
      <h2 className="flex-1 text-h2 text-ink">{children}</h2>
      {action}
    </div>
  );
}

export function InfoNote({ children, icon: Icon = Info, tone = 'info', className }: { children: ReactNode; icon?: LucideIcon; tone?: 'info' | 'warn' | 'success' | 'danger'; className?: string }) {
  const map = {
    info: 'bg-accent-soft text-accent-deep',
    warn: 'bg-warning-bg text-warning',
    success: 'bg-success-bg text-success',
    danger: 'bg-danger-bg text-danger',
  };
  return (
    <div className={cx('flex gap-2.5 rounded-input p-3 text-small leading-[1.45]', map[tone], className)}>
      <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function KeyValue({ k, v, bold, className }: { k: ReactNode; v: ReactNode; bold?: boolean; className?: string }) {
  return (
    <div className={cx('flex items-start justify-between gap-4 py-1.5 text-body', className)}>
      <span className={bold ? 'font-bold text-ink' : 'text-label'}>{k}</span>
      <span className={cx('text-end', bold ? 'font-bold text-ink' : 'text-ink')}>{v}</span>
    </div>
  );
}

export function StatTile({ label, value, className }: { label: ReactNode; value: ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-button bg-surface-alt p-3', className)}>
      <div className="text-small font-medium text-muted">{label}</div>
      <div className="mt-0.5 text-[16px] font-semibold text-ink">{value}</div>
    </div>
  );
}

export function ImagePlaceholder({ label, sub, icon: Icon, className }: { label: string; sub?: string; icon: LucideIcon; className?: string }) {
  const { t } = useT();
  return (
    <div className={cx('flex flex-col items-center justify-center gap-1.5 rounded-input bg-tint p-2 text-center', className)}>
      <Icon className="h-[22px] w-[22px] text-tint-ink" aria-hidden />
      <span className="text-small font-medium text-tint-ink">{t(label)}</span>
      {sub && <span className="text-tiny text-muted">{t(sub)}</span>}
    </div>
  );
}

// ── States ──

export function Spinner({ className }: { className?: string }) {
  const { t } = useT();
  return <Loader2 className={cx('h-6 w-6 animate-spin text-accent', className)} aria-label={t('Loading')} role="status" />;
}

export function LoadingView({ full }: { full?: boolean }) {
  return (
    <div className={cx('flex items-center justify-center', full ? 'min-h-screen' : 'py-16')}>
      <Spinner />
    </div>
  );
}

/** Grey blocks shown while a list loads. */
export function Skeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cx('space-y-3', className)} aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-card bg-card" />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, sub, action }: { icon: LucideIcon; title: string; sub?: string; action?: ReactNode }) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft">
        <Icon className="h-7 w-7 text-accent" aria-hidden />
      </div>
      <h3 className="mt-3.5 text-title text-ink">{t(title)}</h3>
      {sub && <p className="mt-1 max-w-sm text-body text-muted">{t(sub)}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useT();
  const message = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <AlertCircle className="h-8 w-8 text-danger" aria-hidden />
      <p className="mt-3 text-body text-ink">{t(message)}</p>
      {onRetry && (
        <Button variant="secondary" size="md" className="mt-4" onClick={onRetry}>
          {t('Try again')}
        </Button>
      )}
    </div>
  );
}

/** Renders loading / error / empty / data for a TanStack query in one place. */
export function QueryView<T>({
  query,
  empty,
  isEmpty,
  skeleton,
  children,
}: {
  query: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown };
  empty?: ReactNode;
  isEmpty?: (d: T) => boolean;
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isLoading) return <>{skeleton ?? <Skeleton />}</>;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return null;
  if (empty && (isEmpty ? isEmpty(query.data) : Array.isArray(query.data) && query.data.length === 0)) return <>{empty}</>;
  return <>{children(query.data)}</>;
}
