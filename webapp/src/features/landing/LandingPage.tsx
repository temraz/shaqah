// The landing page: the whole journey on Shaqah, from finding an apartment to living in it
// while Shaqah manages the lease.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BellRing, KeyRound, CalendarCheck, CalendarClock, CheckCircle2, FileSignature, FileText, Image as ImageIcon, Home, MapPin, RefreshCcw, Search, ShieldCheck, Upload, UserRound, Wallet } from 'lucide-react';
import { AREA_SHORTS } from '@/lib/areas';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import type { Apartment } from '@/api/types';
import { ApartmentCard } from '@/features/shared/apartment';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { money } from '@/lib/format';
import { Button, ButtonLink, Select } from '@/components/ui';

const MONTHS = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May'];
const MONTHS_AR = ['يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر', 'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو'];
const STATE = ['paid', 'paid', 'paid', 'paid', 'paid', 'paid', 'paid', 'pending', 'due', 'up', 'up', 'up'] as const;
const COLOR = { paid: 'bg-success', pending: 'bg-accent', due: 'bg-gold', late: 'bg-danger', up: 'bg-track' } as const;

export function LandingPage() {
  const { t, lang, ar } = useT();
  const nav = useNavigate();
  const [area, setArea] = useState('');
  const featured = useQuery({ queryKey: ['apartments', 'featured'], queryFn: () => get<{ items: Apartment[] }>('/apartments?limit=3') }).data?.items ?? [];
  return (
    <main>
      {/* Hero: find, then live in it */}
      <section className="relative overflow-hidden bg-accent-deep text-white">
        <div className="absolute inset-0 opacity-25">
          <img src="/uploads/sample-welcome_after.jpg" alt="" className="h-full w-full object-cover" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-accent-deep/70 via-accent-deep/85 to-accent-deep" />
        <div className="relative mx-auto max-w-page px-4 pb-24 pt-16 text-center md:px-6 md:pt-24">
          <h1 className="mx-auto max-w-3xl text-[34px] font-bold leading-[1.15] md:text-[50px]">{t('Find your apartment. We take care of the rest.')}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-[17px] text-white/80">{t('Search, visit, sign, and pay rent, all in one place.')}</p>
          <ol className="mx-auto mt-8 flex max-w-3xl flex-wrap justify-center gap-2">
            {[
              [Search, 'Find'],
              [CalendarCheck, 'Visit'],
              [FileSignature, 'Sign'],
              [Wallet, 'Live and pay'],
            ].map(([Icon, label], i) => {
              const I = Icon as typeof Home;
              return (
                <li key={label as string} className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-body font-semibold backdrop-blur">
                  <span className="ltr flex h-6 w-6 items-center justify-center rounded-full bg-white text-small text-accent-deep">{i + 1}</span>
                  <I className="h-4 w-4" aria-hidden />
                  {t(label as string)}
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* 1 · Find */}
      <section className="relative z-10 mx-auto -mt-10 max-w-3xl px-4">
        <form
          className="flex flex-col gap-3 rounded-card bg-card p-4 shadow-lg sm:flex-row sm:items-center"
          onSubmit={(e) => {
            e.preventDefault();
            nav(area ? `/apartments?area=${encodeURIComponent(area)}` : '/apartments');
          }}
        >
          <div className="flex flex-1 items-center gap-2 rounded-input border border-border px-3.5">
            <MapPin className="h-5 w-5 text-muted" aria-hidden />
            <Select bare value={area} onChange={(e) => setArea(e.target.value)} aria-label={t('City / area')}>
              <option value="">{t('Any area in Cairo and Giza')}</option>
              {AREA_SHORTS.map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" icon={Search}>
            {t('Search apartments')}
          </Button>
        </form>
      </section>

      <section className="mx-auto max-w-page px-4 pt-14 md:px-6">
        <Step n={1} title="Find the right apartment" sub="Real apartments, with the full cost upfront." />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((a) => (
            <ApartmentCard key={a.id} a={a} to={`/apartments/${a.id}`} />
          ))}
        </div>
        <ButtonLink to="/apartments" block icon={Search} className="mt-5 !min-h-[56px]">
          {t('Show all apartments')}
        </ButtonLink>
      </section>

      {/* 2 · Visit and sign */}
      <section className="mx-auto max-w-page px-4 pt-16 md:px-6">
        <Step n={2} title="Visit, then sign" sub="Book a visit in a minute. The contract is ready under Egyptian law." />
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { icon: CalendarCheck, tone: 'bg-accent text-white', title: 'Visit confirmed', sub: 'Pick a day and a time' },
            { icon: FileSignature, tone: 'bg-accent text-white', title: 'Contract ready', sub: 'Under Egyptian law, furniture list included' },
            { icon: KeyRound, tone: 'bg-success text-white', title: 'Signed. Welcome home!', sub: 'Your payments timeline starts now' },
          ].map((x) => (
            <li key={x.title} className="relative flex flex-col items-center rounded-card bg-card px-5 pb-6 pt-5 text-center">
              <span className={cx('flex h-14 w-14 items-center justify-center rounded-full ring-8 ring-bg', x.tone)}>
                <x.icon className="h-7 w-7" aria-hidden />
              </span>
              <h3 className="mt-4 text-title text-ink">{t(x.title)}</h3>
              <p className="mt-1 text-small text-muted">{t(x.sub)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 3 · Live and manage */}
      <section className="mx-auto max-w-page px-4 pt-16 md:px-6">
        <Step n={3} title="Live in it, Shaqah manages the rest" sub="Rent, receipts and renewal, tracked every month." />
        <div className="mt-6 rounded-card bg-accent-deep p-5 text-white">
          <div className="flex items-center justify-between text-small text-white/80">
            <span>{t('A 12-month lease on Shaqah')}</span>
            <span>{t('7 paid · 1 waiting for approval · 1 due')}</span>
          </div>
          <ol className="mt-3 flex gap-1.5">
            {STATE.map((x, i) => (
              <li key={i} className="flex-1">
                <span className={cx('block h-4 rounded', COLOR[x])} />
                <span className="mt-1 block text-center text-[10px] text-white/70">{(ar ? MONTHS_AR : MONTHS)[i]}</span>
              </li>
            ))}
          </ol>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-small text-white/80">
            {[
              ['bg-success', 'Paid'],
              ['bg-accent', 'Waiting for approval'],
              ['bg-gold', 'Due soon'],
              ['bg-track', 'Upcoming'],
            ].map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-1.5">
                <span className={cx('h-2.5 w-2.5 rounded-full', c)} />
                {t(l)}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Monthly cycle */}
      <section className="mx-auto max-w-page px-4 pt-8 md:px-6">
        <h3 className="text-h2 text-ink">{t('Rent that tracks itself, every month')}</h3>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {[
            { icon: BellRing, who: 'Shaqah', title: 'Reminder', text: '3 days before rent is due.' },
            { icon: Upload, who: 'Tenant', title: 'Pays and uploads proof', text: 'A screenshot or a receipt photo.' },
            { icon: CheckCircle2, who: 'Owner', title: 'Approves', text: 'One tap, marked as paid.' },
            { icon: FileText, who: 'Both', title: 'Records for good', text: 'Saved in both accounts.' },
          ].map((s) => (
            <div key={s.title} className="rounded-card bg-card p-5">
              <s.icon className="h-6 w-6 text-accent" aria-hidden />
              <p className="mt-3 text-small font-semibold text-accent">{t(s.who)}</p>
              <h3 className="text-title text-ink">{t(s.title)}</h3>
              <p className="mt-1 text-body text-muted">{t(s.text)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Two views */}
      <section className="mx-auto max-w-page px-4 pt-16 md:px-6">
        <h3 className="text-h2 text-ink">{t('One lease, two clear views')}</h3>
        
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          <ViewCard
            icon={Home}
            title="The owner sees"
            rows={[
              { icon: Upload, tone: 'info', title: t('Hany sent proof for January'), sub: t('InstaPay screenshot · {x}', { x: money(lang, 22000) }), action: t('Approve') },
              { icon: AlertTriangle, tone: 'danger', title: t('Rent for November is 9 days late'), sub: t('The tenant was reminded twice') },
              { icon: CalendarClock, tone: 'warn', title: t('Lease ends in 45 days'), sub: t('Renew at {x} (10% yearly increase)', { x: money(lang, 24200) }), action: t('Renew') },
            ]}
          />
          <ViewCard
            icon={UserRound}
            title="The tenant sees"
            rows={[
              { icon: Wallet, tone: 'warn', title: t('February rent of {x} is due in 5 days', { x: money(lang, 22000) }), sub: t('Pay by transfer, InstaPay or cash'), action: t("I've paid") },
              { icon: CheckCircle2, tone: 'success', title: t('The owner confirmed your January payment'), sub: t('Receipt saved in your account') },
              { icon: FileSignature, tone: 'info', title: t('Your contract'), sub: t('Signed · 12 months · ends May 2027'), action: t('Open') },
            ]}
          />
        </div>
      </section>

      {/* Contract & inventory & renewal */}
      <section className="mx-auto max-w-page px-4 pt-16 md:px-6">
        <div className="grid gap-4 lg:grid-cols-3">
          <Big icon={FileSignature} title="The contract, always at hand" text="Open or print it any time." />
          <Big icon={ShieldCheck} title="Your deposit, safe" text="Written in the contract, returned when you leave." />
          <Big icon={RefreshCcw} title="Renew or move on" text="A reminder two months before the end." />
        </div>
      </section>

      {/* Numbers */}
      <section className="mx-auto max-w-page px-4 pt-16 md:px-6">
        <div className="grid gap-4 rounded-card bg-accent-deep p-6 text-white sm:grid-cols-3 md:p-8">
          {[
            ['3 days', 'reminder before every rent date'],
            ['1 tap', 'to record your payment'],
            ['0', 'notebooks or lost receipts'],
          ].map(([n, l]) => (
            <div key={l} className="text-center">
              <div className="text-[40px] font-bold">{t(n)}</div>
              <div className="text-body text-white/80">{t(l)}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-page px-4 pt-16 md:px-6">
        <div className="flex flex-col items-center gap-4 rounded-card bg-card p-8 text-center">
          <h2 className="text-[26px] font-bold text-ink">{t('Start with the right apartment')}</h2>
          
          <div className="flex flex-col gap-2 sm:flex-row">
            <ButtonLink to="/apartments" icon={Search}>
              {t('Find an apartment')}
            </ButtonLink>
            <ButtonLink to="/owners" variant="secondary" icon={Home}>
              {t('I own an apartment')}
            </ButtonLink>
          </div>
        </div>
      </section>
    </main>
  );
}

type Row = { icon: typeof Home; tone: 'info' | 'warn' | 'danger' | 'success'; title: string; sub: string; action?: string };
const TONES = { info: 'bg-accent-soft text-accent', warn: 'bg-warning-bg text-warning', danger: 'bg-danger-bg text-danger', success: 'bg-success-bg text-success' };

function ViewCard({ icon: Icon, title, rows }: { icon: typeof Home; title: string; rows: Row[] }) {
  const { t } = useT();
  return (
    <div className="rounded-card bg-card p-5">
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 text-accent" aria-hidden />
        <h3 className="text-h2">{t(title)}</h3>
      </div>
      <ul className="mt-4 space-y-2">
        {rows.map((r) => (
          <li key={r.title} className="flex items-center gap-3 rounded-input border border-line p-3">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', TONES[r.tone])}>
              <r.icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-semibold">{r.title}</span>
              <span className="block text-small text-muted">{r.sub}</span>
            </span>
            {r.action && <span className="shrink-0 rounded-button bg-accent px-3 py-1.5 text-small font-semibold text-white">{r.action}</span>}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-2 rounded-input bg-surface-alt p-3 text-small text-muted">
        <ImageIcon className="h-4 w-4" aria-hidden />
        {t('Proof files and receipts open right inside the app')}
      </div>
    </div>
  );
}

function Big({ icon: Icon, title, text }: { icon: typeof Home; title: string; text: string }) {
  const { t } = useT();
  return (
    <div className="rounded-card bg-card p-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-tile bg-accent-soft">
        <Icon className="h-6 w-6 text-accent" aria-hidden />
      </div>
      <h3 className="mt-4 text-h2 text-ink">{t(title)}</h3>
      <p className="mt-2 text-body text-muted">{t(text)}</p>
    </div>
  );
}

function Step({ n, title, sub }: { n: number; title: string; sub: string }) {
  const { t } = useT();
  return (
    <div className="flex items-start gap-4">
      <span className="ltr flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-[20px] font-bold text-white">{n}</span>
      <div>
        <h2 className="text-[26px] font-bold leading-tight text-ink md:text-[30px]">{t(title)}</h2>
        <p className="mt-1 max-w-2xl text-body text-muted">{t(sub)}</p>
      </div>
    </div>
  );
}
