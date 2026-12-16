// Public layout: landing page, browsing and apartment pages before signing in.
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { ButtonLink } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { useMe } from '@/api/session';
import { LanguageButton } from './LanguageButton';
import { NotificationsBell } from './NotificationsBell';
import { POPULAR_AREAS, areaSlug } from '@/lib/seo';

export const HOME: Record<string, string> = { owner: '/owner', tenant: '/tenant', broker: '/broker', admin: '/admin' };

const MENU = [
  ['/', 'Home'],
  ['/apartments', 'Find an apartment'],
  ['/owners', 'Owners'],
] as const;

export function PublicShell() {
  const { t } = useT();
  const me = useMe();
  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-page items-center gap-3 px-4 md:px-6">
          <Link to="/" aria-label={t('Shaqah')}>
            <Logo />
          </Link>
          <nav aria-label={t('Main')} className="hidden flex-1 items-center gap-1 md:flex">
            {MENU.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) =>
                  cx('inline-flex h-10 items-center rounded-full px-4 text-body font-semibold', isActive ? 'bg-accent-soft text-accent-deep' : 'text-ink hover:bg-surface-alt')
                }
              >
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <div className="flex-1 md:hidden" />
          <div className="ms-auto flex items-center gap-1">
            <LanguageButton />
            {me && <NotificationsBell />}
            {me ? (
              <ButtonLink to={HOME[me.role]} className="!min-h-[40px] !px-4 !text-body">
                {t('My account')}
              </ButtonLink>
            ) : (
              <>
                <Link to="/login" className="hidden h-10 items-center rounded-full px-4 text-body font-semibold text-ink hover:bg-surface-alt sm:inline-flex">
                  {t('Sign in')}
                </Link>
                <ButtonLink to="/login?role=owner" className="!min-h-[40px] !px-4 !text-body">
                  {t('List your apartment')}
                </ButtonLink>
              </>
            )}
          </div>
        </div>
        <nav aria-label={t('Main')} className="flex gap-1 overflow-x-auto border-t border-line px-4 py-2 md:hidden">
          {MENU.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) => cx('inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-small font-semibold', isActive ? 'bg-accent-soft text-accent-deep' : 'text-ink')}
            >
              {t(label)}
            </NavLink>
          ))}
        </nav>
      </header>
      <Outlet />
      <footer className="mt-16 bg-ink text-white">
        <div className="mx-auto flex max-w-page flex-col gap-6 px-4 py-10 md:flex-row md:items-center md:px-6">
          <div className="flex-1">
            <Logo light className="h-12" />
            <p className="mt-3 max-w-md text-small text-white/70">{t('Rent out your apartment and manage its contract and rent in one place.')}</p>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-body text-white/80">
            <Link to="/apartments" className="hover:text-white">
              {t('Find an apartment')}
            </Link>
            <Link to="/owners" className="hover:text-white">
              {t('For owners')}
            </Link>
          </nav>
        </div>
        <nav className="mx-auto max-w-page px-4 pb-8 md:px-6" aria-label={t('Apartments for rent')}>
          <p className="mb-2 text-small font-semibold text-white/80">{t('Apartments for rent')}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-small text-white/60">
            {POPULAR_AREAS.map((a) => (
              <li key={a}>
                <Link to={`/rent/${areaSlug(a)}`} className="hover:text-white">
                  {t('Apartments for rent in {area}', { area: t(a) })}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/rent" className="font-semibold text-white/80 hover:text-white">
                {t('All areas')}
              </Link>
            </li>
          </ul>
        </nav>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-t border-white/10 py-4 text-center text-small text-white/50">
          <span>© 2026 {t('Shaqah')}</span>
          <Link to="/terms" className="hover:text-white">
            {t('Terms of service')}
          </Link>
          <Link to="/privacy" className="hover:text-white">
            {t('Privacy policy')}
          </Link>
        </div>
      </footer>
    </div>
  );
}
