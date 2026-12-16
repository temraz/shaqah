// Signed-in layout (from Shattab): top bar with links on desktop, bottom tab bar on phones.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, UserCircle2, type LucideIcon } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { Avatar, Badge } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { useSession } from '@/api/session';
import { LanguageButton } from './LanguageButton';
import { NotificationsBell } from './NotificationsBell';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  count?: number;
}

const ROLE_LABEL = { owner: 'Owner', tenant: 'Tenant', broker: 'Property manager', admin: 'Admin' } as const;

function AccountMenu() {
  const { t } = useT();
  const { me, signOut } = useSession();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!me) return null;
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('Account')} className="flex h-10 items-center gap-2 rounded-full px-1.5 hover:bg-surface-alt">
        <Avatar name={me.name} size={32} />
      </button>
      {open && (
        <div className="absolute end-0 top-12 z-40 w-64 rounded-card border border-line bg-card p-2 shadow-lg">
          <div className="border-b border-line px-3 pb-3 pt-1">
            <div className="text-body font-semibold text-ink">{me.name}</div>
            <div className="text-small text-muted">
              {t(ROLE_LABEL[me.role])} · <span className="ltr">{me.email}</span>
            </div>
          </div>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-button px-3 py-2.5 text-start text-body hover:bg-surface-alt"
            onClick={() => {
              signOut();
              nav('/login');
            }}
          >
            <UserCircle2 className="h-5 w-5 text-muted" aria-hidden />
            {t('Switch account')}
          </button>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-button px-3 py-2.5 text-start text-body text-danger hover:bg-danger-bg"
            onClick={() => {
              signOut();
              nav('/');
            }}
          >
            <LogOut className="h-5 w-5" aria-hidden />
            {t('Sign out')}
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell({ items, home }: { items: NavItem[]; home: string }) {
  const { t } = useT();
  const loc = useLocation();
  // Full-screen flows (listing form) hide the bottom bar on phones.
  // One page only (owner, admin): no tab bar, the logo is the way home.
  const focused = (/\/(new|edit)/.test(loc.pathname) && !/contracts\/.+\/edit/.test(loc.pathname)) || items.length <= 1;

  return (
    <div className="min-h-screen bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-button focus:bg-card focus:px-4 focus:py-2">
        {t('Skip to content')}
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-card">
        <div className="mx-auto flex h-16 max-w-page items-center gap-4 px-4 md:px-6">
          <Link to={home} className="shrink-0" aria-label={t('Shaqah')}>
            <Logo />
          </Link>
          <nav aria-label={t('Main')} className={cx('hidden flex-1 items-center gap-1', items.length > 1 && 'lg:flex')}>
            {items.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                className={({ isActive }) => cx('inline-flex h-10 items-center gap-2 rounded-full px-4 text-body font-semibold', isActive ? 'bg-accent-soft text-accent-deep' : 'text-ink hover:bg-surface-alt')}
              >
                <i.icon className="h-[18px] w-[18px]" aria-hidden />
                {t(i.label)}
                <Badge count={i.count ?? 0} />
              </NavLink>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-1">
            <LanguageButton />
            <NotificationsBell />
            <AccountMenu />
          </div>
        </div>
      </header>

      <main id="main" className={cx('mx-auto max-w-page px-4 py-5 md:px-6 md:py-8', !focused && 'pb-28 lg:pb-10')}>
        <Outlet />
      </main>

      {!focused && (
        <nav aria-label={t('Main')} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
          <ul className="flex h-nav">
            {items.map((i) => (
              <li key={i.to} className="min-w-0 flex-1">
                <NavLink to={i.to} end={i.end} className="flex h-full flex-col items-center justify-center gap-1">
                  {({ isActive }) => (
                    <>
                      <span className={cx('relative flex h-8 w-14 max-w-full items-center justify-center rounded-full', isActive && 'bg-accent-soft')}>
                        <i.icon className={cx('h-5 w-5', isActive ? 'text-accent-deep' : 'text-ink')} aria-hidden />
                        <Badge count={i.count ?? 0} className="absolute -top-1 end-2" />
                      </span>
                      <span className="max-w-full truncate px-0.5 text-[12px] font-semibold text-ink">{t(i.label)}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
