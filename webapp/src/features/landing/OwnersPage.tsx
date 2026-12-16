// Shaqah's landing page, for owners: list your apartment, Shaqah finds the tenant, and you manage the
// rent and the contract of that apartment in one place.
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BadgeCheck, BellRing, CalendarCheck, CheckCircle2, Clock3, FileSignature, Home, KeyRound, Receipt, ShieldCheck, Sofa, Upload, Wallet,
} from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { money } from '@/lib/format';
import { ButtonLink, Pill } from '@/components/ui';

export function OwnersPage() {
  const { t, ar } = useT();
  const Arrow = ar ? ArrowLeft : ArrowRight;

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden bg-accent-deep text-white">
        <div className="absolute inset-0 opacity-25">
          <img src="/uploads/sample-modern.jpg" alt="" className="h-full w-full object-cover" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-accent-deep/70 via-accent-deep/80 to-accent-deep" />
        <div className="relative mx-auto grid max-w-page items-center gap-10 px-4 py-14 md:px-6 md:py-20 lg:grid-cols-[1fr_1fr]">
          <div>
            <Pill tone="info" icon={KeyRound} className="!bg-white/15 !text-white">
              {t('For apartment owners')}
            </Pill>
            <h1 className="mt-4 text-[34px] font-bold leading-[1.15] tracking-tight md:text-[46px]">{t('We rent out your apartment and manage it, hassle-free')}</h1>
            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-white/85">
              {t('List your apartment and we take care of the rest: finding the tenant, the visits, the contract, and every month’s rent until the lease ends.')}
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <ButtonLink to="/login?role=owner" className="!bg-white !text-accent-deep hover:!bg-accent-soft" icon={Home}>
                {t('List your apartment')}
              </ButtonLink>
              <ButtonLink to="/login" variant="secondary" className="!border-white/40 !bg-transparent !text-white hover:!bg-white/10">
                {t('Sign in')}
              </ButtonLink>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-small text-white/80">
              {['Free to list', 'Contract under Egyptian law', 'Rent reminders built in'].map((x) => (
                <span key={x} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" aria-hidden />
                  {t(x)}
                </span>
              ))}
            </div>
          </div>
          <ApartmentPreview />
        </div>
      </section>

      {/* One apartment, fully managed: three stages */}
      <section id="owners" className="mx-auto max-w-page scroll-mt-20 px-4 pt-16 md:px-6">
        <h2 className="text-center text-[28px] font-bold text-ink md:text-[34px]">{t('Everything about your apartment on one page')}</h2>
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {[
            { icon: CalendarCheck, step: 'Before', title: 'We find the tenant', chips: ['Visits', 'Offers', 'Negotiation'], img: '/uploads/sample-modern.jpg' },
            { icon: FileSignature, step: 'Signing', title: 'A ready contract', chips: ['Egyptian law', 'Furniture list', 'One-click approval'], img: '/uploads/sample-japandi.jpg' },
            { icon: Wallet, step: 'Every month', title: 'Rent on track', chips: ['Payment proofs', 'Reminders', 'Renewal'], img: '/uploads/sample-neo_classic.jpg' },
          ].map((c, i) => (
            <article key={c.title} className="group overflow-hidden rounded-card bg-card shadow-sm transition-shadow hover:shadow-lg">
              <div className="relative h-36 overflow-hidden">
                <img src={c.img} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-accent-deep/90 via-accent-deep/40 to-transparent" />
                <span className="absolute bottom-3 start-4 inline-flex items-center gap-2 text-white">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-accent-deep">
                    <c.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="text-small font-semibold text-white/90">
                    <span className="ltr">{i + 1}</span> · {t(c.step)}
                  </span>
                </span>
              </div>
              <div className="p-5">
                <h3 className="text-h2 text-ink">{t(c.title)}</h3>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.chips.map((x) => (
                    <span key={x} className="rounded-full bg-accent-soft px-3 py-1 text-small font-medium text-accent-deep">
                      {t(x)}
                    </span>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </div>

        <ul className="mt-6 flex flex-wrap justify-center gap-2">
          {[
            [BellRing, 'Rent reminders'],
            [Clock3, 'Lease end alerts'],
            [Sofa, 'Furniture verified'],
            [ShieldCheck, 'Private address'],
          ].map(([Icon, label]) => {
            const I = Icon as typeof Home;
            return (
              <li key={label as string} className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-4 py-2 text-body font-medium text-ink">
                <I className="h-4 w-4 text-accent" aria-hidden />
                {t(label as string)}
              </li>
            );
          })}
        </ul>
      </section>

      {/* The steps: a simple timeline */}
      <section className="mx-auto max-w-page px-4 pt-16 md:px-6">
        <h2 className="text-center text-[28px] font-bold text-ink">{t('From listing to rent in your account')}</h2>
        <ol className="relative mt-10 grid gap-6 md:grid-cols-4">
          <span aria-hidden className="absolute inset-x-[12%] top-7 hidden h-0.5 bg-gradient-to-l from-accent via-accent/40 to-success md:block" />
          {[
            { icon: Home, title: 'List it' },
            { icon: BadgeCheck, title: 'We find the tenant' },
            { icon: FileSignature, title: 'Sign' },
            { icon: Receipt, title: 'Collect the rent' },
          ].map((s, i) => (
            <li key={s.title} className="relative flex flex-col items-center text-center">
              <span className={cx('relative z-10 flex h-14 w-14 items-center justify-center rounded-full text-white ring-8 ring-bg', i === 3 ? 'bg-success' : 'bg-accent')}>
                <s.icon className="h-6 w-6" aria-hidden />
              </span>
              <h3 className="mt-3 text-title text-ink">{t(s.title)}</h3>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-accent-soft p-6 text-center md:flex-row md:text-start">
          <div className="flex-1">
            <h3 className="text-h2 text-accent-deep">{t('Ready to rent out your apartment?')}</h3>
            <p className="mt-1 text-body text-muted">{t('Listing is free. Shaqah earns only when your apartment is rented.')}</p>
          </div>
          <ButtonLink to="/login?role=owner" icon={Arrow}>
            {t('List your apartment')}
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}

/** A static picture of one apartment's page: the lease, this year's payments and what needs doing. */
function ApartmentPreview() {
  const { t, lang } = useT();
  const months = ['paid', 'paid', 'paid', 'paid', 'paid', 'paid', 'paid', 'paid', 'pending', 'due', 'up', 'up'];
  const color = { paid: 'bg-success', pending: 'bg-accent', due: 'bg-gold', up: 'bg-track' } as const;
  return (
    <div className="hidden rounded-card bg-card p-5 text-ink shadow-2xl lg:block" role="img" aria-label={t('Example of an apartment page on Shaqah')}>
      <div className="flex gap-3">
        <img src="/uploads/sample-japandi.jpg" alt="" className="h-16 w-20 rounded-tile object-cover" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-title">{t('2-bedroom apartment · Maadi')}</span>
            <Pill tone="success">{t('Rented')}</Pill>
          </div>
          <div className="mt-0.5 text-small text-muted">{t('Lease until May 2027 · {x} / month', { x: money(lang, 22000) })}</div>
        </div>
      </div>

      <div className="mt-4 rounded-input bg-surface-alt p-3">
        <div className="flex items-center justify-between text-small">
          <span className="font-semibold">{t('Payments timeline')}</span>
          <span className="text-muted">{t('8 of 12 paid')}</span>
        </div>
        <div className="mt-2 flex gap-1">
          {months.map((m, i) => (
            <span key={i} className={cx('h-3 flex-1 rounded-sm', color[m as keyof typeof color])} />
          ))}
        </div>
      </div>

      <ul className="mt-4 space-y-2">
        <li className="flex items-center gap-3 rounded-input border border-line p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Upload className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">{t('Tenant sent proof for January')}</span>
            <span className="block text-small text-muted">{t('InstaPay screenshot · {x}', { x: money(lang, 22000) })}</span>
          </span>
          <span className="rounded-button bg-accent px-3 py-1.5 text-small font-semibold text-white">{t('Approve')}</span>
        </li>
        <li className="flex items-center gap-3 rounded-input border border-line p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-warning-bg text-warning">
            <Clock3 className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">{t('February rent due in 5 days')}</span>
            <span className="block text-small text-muted">{t('The tenant gets a reminder automatically')}</span>
          </span>
        </li>
        <li className="flex items-center gap-3 rounded-input border border-line p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-success-bg text-success">
            <FileSignature className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">{t('Contract and furniture list')}</span>
            <span className="block text-small text-muted">{t('Signed · 6 items verified by invoice')}</span>
          </span>
        </li>
      </ul>
      <Link to="/login?role=owner" className="sr-only">
        {t('List your apartment')}
      </Link>
    </div>
  );
}
