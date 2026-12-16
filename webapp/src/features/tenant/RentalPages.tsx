// The tenant's own rentals: what needs doing, the apartment, the payments timeline and the lease.
import { Link, Navigate, useParams } from 'react-router-dom';
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, FileSignature, Home, Phone, Wallet, type LucideIcon } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { dateLabel, daysUntil, money, monthLabel, perMonth } from '@/lib/format';
import { Avatar, ButtonLink, Card, EmptyState, InfoNote, Pill } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import { LoadingView } from '@/components/ui';
import { ApartmentCard, Cover, Facts, aptTitle } from '@/features/shared/apartment';
import { ContractPanel } from '@/features/owner/RentPages';
import { LeaseDocument } from '@/features/contracts/LeaseDocument';
import type { Apartment, Contact, Contract, RentPayment } from '@/api/types';

interface RentalData {
  contract: Contract;
  apartment: Apartment;
  owner: Contact | null;
  broker: Contact | null;
  payments: RentPayment[];
  missing: string[];
}

export function MyRentalsPage() {
  const { t, lang } = useT();
  const q = useInfiniteList<{ contract: Contract; apartment: Apartment; late: boolean }>(['rentals', 'list'], '/me/rentals');
  if (q.isLoading) return <LoadingView />;
  const list = q.items;
  if (list.length === 1) return <Navigate to={`/tenant/rentals/${list[0].contract.id}`} replace />;
  return (
    <>
      <PageHeader title={t('My rental')} sub={t('The apartment you rent through Shaqah, its payments and contract.')} />
      {list.length === 0 ? (
        <EmptyState icon={Home} title="You are not renting through Shaqah yet" sub="When you sign a contract for an apartment, it shows up here with its payments." action={<ButtonLink to="/tenant">{t('Browse apartments')}</ButtonLink>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map(({ contract: c, apartment: a, late }) => {
            return (
              <ApartmentCard
                key={c.id}
                a={{ ...a, rent: c.rent }}
                to={`/tenant/rentals/${c.id}`}
                label={c.status === 'draft' ? { text: t('Contract in progress'), tone: 'warn' } : late ? { text: t('Late rent'), tone: 'danger' } : { text: t('Until {d}', { d: dateLabel(lang, c.end) }), tone: 'success' }}
              />
            );
          })}
        </div>
      )}
      <LoadMore list={q} />
    </>
  );
}

type Row = { key: string; icon: LucideIcon; tone: 'danger' | 'warn' | 'info'; title: string; sub: string; action?: React.ReactNode };

function TenantAttention({ d }: { d: RentalData }) {
  const { t, lang, ar } = useT();
  const { contract: c, broker, owner } = d;
  const Chevron = ar ? ChevronLeft : ChevronRight;
  const rows: Row[] = [];
  const call = (phone?: string | null, label = 'Call') =>
    phone ? (
      <a href={`tel:${phone}`} className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-button border border-border px-3 text-small font-semibold text-accent hover:bg-surface-alt">
        <Phone className="h-4 w-4" aria-hidden />
        {t(label)}
      </a>
    ) : undefined;

  if (c.status === 'draft') {
    const missing = [!/^\d{14}$/.test(c.tenant_id_no ?? '') && t("tenant's national ID"), !c.tenant_address?.trim() && t("tenant's address")].filter(Boolean);
    rows.push({
      key: 'draft',
      icon: FileSignature,
      tone: 'warn',
      title: t(missing.length ? 'Send your details to the property manager to finish your contract' : 'Your contract is waiting for the owner to approve'),
      sub: missing.length ? t('Still missing: {list}', { list: missing.join(ar ? '، ' : ', ') }) : t('You will be notified when it is signed.'),
      action: missing.length ? call(broker?.phone, 'Call property manager') : undefined,
    });
  } else {
    for (const p of d.payments) {
      const st = p.status;
      if (st === 'late')
        rows.push({
          key: p.id,
          icon: AlertTriangle,
          tone: 'danger',
          title: t('Rent for {month} is {n} days late', { month: monthLabel(lang, p.due), n: -daysUntil(p.due) }),
          sub: t("{x} · After you pay, tap I've paid and attach the proof", { x: money(lang, p.amount) }),
          action: call(owner?.phone, 'Call owner'),
        });
      if (st === 'pending') rows.push({ key: p.id, icon: Wallet, tone: 'info', title: t('Waiting for the owner to confirm your payment for {month}', { month: monthLabel(lang, p.due) }), sub: money(lang, p.amount) });
      if (st === 'due') rows.push({ key: p.id, icon: Wallet, tone: 'warn', title: t('Rent of {x} is due {d}', { x: money(lang, p.amount), d: dateLabel(lang, p.due) }), sub: t('Pay by bank transfer, InstaPay or cash with a receipt') });
    }
    const left = daysUntil(c.end);
    if (left <= 60)
      rows.push({
        key: 'lease',
        icon: CalendarClock,
        tone: 'warn',
        title: t('Your lease ends in {n} days', { n: left }),
        sub: t('Ends {d} · Talk to your property manager to renew, or plan your move', { d: dateLabel(lang, c.end) }),
        action: call(broker?.phone, 'Call property manager'),
      });
    if (!rows.length) {
      const next = d.payments.find((p) => !p.paid_at);
      if (next) rows.push({ key: 'next', icon: Wallet, tone: 'info', title: t('Next rent {x} on {d}', { x: money(lang, next.amount), d: dateLabel(lang, next.due) }), sub: t('All paid so far. Nothing urgent.') });
    }
  }
  const tones = { danger: 'bg-danger-bg text-danger', warn: 'bg-warning-bg text-warning', info: 'bg-accent-soft text-accent' };
  return (
    <section>
      <h2 className="mb-3 text-h2">{t('Needs your attention')}</h2>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-3 rounded-card bg-card p-4">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', tones[r.tone])}>
              <r.icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-semibold">{r.title}</span>
              <span className="block text-small text-muted">{r.sub}</span>
            </span>
            {r.action ?? <Chevron className="hidden h-5 w-5 text-transparent sm:block" aria-hidden />}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RentalPage() {
  const { id } = useParams();
  const { t, lang } = useT();
  const q = useQuery({ queryKey: ['rental', id], queryFn: () => get<RentalData>(`/rentals/${id}`) });
  const all = useQuery({ queryKey: ['rentals'], queryFn: () => get<unknown[]>('/me/rentals') });
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to="/tenant/rentals" replace />;
  const { contract: c, apartment: a, owner, broker, payments } = q.data;
  const several = (all.data?.length ?? 0) > 1;
  const contact = (label: string, u?: Contact | null) =>
    u && (
      <div className="flex min-w-0 items-center gap-2">
        <Avatar name={u.name} size={36} />
        <div className="min-w-0">
          <div className="text-tiny text-muted">{t(label)}</div>
          <div className="truncate text-body font-semibold">{u.name}</div>
          <a href={`tel:${u.phone}`} className="ltr text-small text-accent">
            {u.phone}
          </a>
        </div>
      </div>
    );

  return (
    <>
      <PageHeader back={several ? '/tenant/rentals' : undefined} title={aptTitle(t, a)} sub={t(a.area_name)} actions={c.status === 'draft' ? <Pill tone="warn">{t('Contract in progress')}</Pill> : <Pill tone="success">{t('Active lease')}</Pill>} />

      <TenantAttention d={q.data} />

      <Card className="mt-6 flex flex-col gap-4 p-4 md:flex-row md:items-center">
        <Cover a={a} className="h-32 w-full shrink-0 rounded-tile md:h-28 md:w-44" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-h2 text-accent-deep">{perMonth(lang, c.rent)}</span>
            {a.furnishing && <Pill>{t(a.furnishing)}</Pill>}
          </div>
          <p className="mt-1 text-small text-muted">{c.unit_desc || `${a.address} · ${t(a.area_name)}`}</p>
          <Facts a={a} className="mt-2" />
          <Link to={`/tenant/apartments/${a.id}?public`} className="mt-2 inline-block text-small font-semibold text-accent hover:underline">
            {t('Photos and full details')}
          </Link>
        </div>
        <div className="flex shrink-0 flex-col gap-3 border-line md:w-56 md:border-s md:ps-4">
          {contact('Owner', owner)}
          {contact('Property manager', broker)}
        </div>
      </Card>

      <section className="mt-6">
        {c.status === 'draft' ? (
          <>
            <InfoNote icon={FileSignature} className="mb-4">
              {t('This is the contract your property manager is preparing. Once the owner approves it, your payments timeline starts here.')}
            </InfoNote>
            <Card className="p-6">
              <LeaseDocument c={c} a={a} />
            </Card>
          </>
        ) : (
          <>
            <h2 className="mb-3 text-h2">{t('Payments and contract')}</h2>
            <ContractPanel c={c} a={a} payments={payments} tenantView />
            <p className="mt-3 text-small text-muted">{t("Paid? Tap I've paid on the month and attach the transfer screenshot or receipt. The owner confirms it.")}</p>
          </>
        )}
      </section>
    </>
  );
}
