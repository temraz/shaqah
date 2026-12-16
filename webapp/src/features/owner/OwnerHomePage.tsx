// Owner's home: rent this month, what needs attention, and every apartment they own (filtered by state).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, Building2, CalendarClock, ChevronLeft, ChevronRight, FileSignature, Plus, Wallet } from 'lucide-react';
import { useT } from '@/i18n';
import { dateLabel, daysUntil, money, monthLabel, perMonth } from '@/lib/format';
import { ButtonLink, EmptyState, LoadingView, StatTile, type Tone } from '@/components/ui';
import { cx } from '@/lib/cx';
import { PageHeader } from '@/layouts/PageHeader';
import { get } from '@/api/client';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import { useMe } from '@/api/session';
import { ApartmentCard, aptTitle } from '@/features/shared/apartment';
import type { Apartment } from '@/api/types';

interface Attention {
  kind: 'contract' | 'claim' | 'late' | 'due' | 'lease';
  apartment_id: string;
  apartment: Apartment;
  contract_id: string;
  payment_id?: string;
  tenant: string;
  rent?: number;
  sent?: boolean;
  missing?: number;
  no_invoice?: number;
  due?: string;
  amount?: number;
  end?: string;
}

interface Dashboard {
  rent: { collected_month: number; expected_month: number; late: number; collected_year: number; apartments: number; rented: number };
  attention: Attention[];
  phase_counts: Record<Phase, number>;
}

const GROUPS = [
  ['rented', 'Rented'],
  ['contract', 'Contract in progress'],
  ['looking', 'Looking for a tenant'],
  ['waiting', 'Waiting for a property manager'],
  ['draft', 'Drafts and paused'],
] as const;

type Phase = (typeof GROUPS)[number][0];
const PHASE_LABEL: Record<Phase, [string, Tone]> = {
  rented: ['Rented', 'success'],
  contract: ['Contract in progress', 'warn'],
  looking: ['Looking for a tenant', 'info'],
  waiting: ['Waiting for a property manager', 'warn'],
  draft: ['Draft', 'neutral'],
};
const PHASE_DOT: Record<Phase, string> = { rented: 'bg-success', contract: 'bg-gold', looking: 'bg-accent', waiting: 'bg-warning', draft: 'bg-muted' };

export function OwnerHomePage() {
  const { t, lang, ar } = useT();
  const me = useMe()!;
  const [filter, setFilter] = useState<Phase | 'all'>('all');
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => get<Dashboard>('/owner/dashboard') });
  const page = useInfiniteList<{ apartment: Apartment; phase: Phase }>(['owner-apartments', filter], `/owner/apartments${filter === 'all' ? '' : `?phase=${filter}`}`);
  const Chevron = ar ? ChevronLeft : ChevronRight;
  if (q.isLoading || !q.data) return <LoadingView />;
  const { rent, attention } = q.data;
  const counts = q.data.phase_counts;
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  const byId = new Map(attention.map((x) => [x.apartment_id, x.apartment]));
  const of = (kind: Attention['kind']) => attention.filter((x) => x.kind === kind);
  const lateTotal = rent.late;

  return (
    <>
      <PageHeader
        title={t('Welcome, {name}', { name: me.name.split(' ')[0] })}
        sub={t('Your apartments, rent and contracts in one place.')}
        actions={
          <ButtonLink to="/owner/apartments/new" icon={Plus} className="hidden sm:inline-flex">
            {t('Add apartment')}
          </ButtonLink>
        }
      />

      <section aria-label={t('Rent this month')} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile className="!bg-card !p-4" label={t('Collected this month')} value={<span className="text-success">{money(lang, rent.collected_month)}</span>} />
        <StatTile className="!bg-card !p-4" label={t('Expected this month')} value={money(lang, rent.expected_month)} />
        <StatTile className="!bg-card !p-4" label={t('Late payments')} value={<span className={lateTotal ? 'text-danger' : ''}>{money(lang, lateTotal)}</span>} />
        <StatTile className="!bg-card !p-4" label={t('Apartments')} value={t('{n} total · {r} rented', { n: rent.apartments, r: rent.rented })} />
      </section>

      {attention.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-h2">{t('Needs your attention')}</h2>
          <ul className="space-y-2">
            {of('contract').map((c) => {
              const a = byId.get(c.apartment_id)!;
              const missing = c.missing ?? 0;
              const noInvoice = c.no_invoice ?? 0;
              const sub = [aptTitle(t, a), t(a.area_short), perMonth(lang, c.rent ?? 0), missing ? t('{n} details missing', { n: missing }) : t('Ready to approve'), noInvoice ? t('{n} items have no invoice yet.', { n: noInvoice }) : ''].filter(Boolean).join(' · ');
              return (
                <AttentionRow
                  key={c.contract_id}
                  to={`/owner/apartments/${a.id}`}
                  icon={FileSignature}
                  tone="warn"
                  title={t(missing ? 'Fill in the contract details with {name}' : c.sent ? 'Contract with {name} is ready for your approval' : 'Your property manager is preparing a contract with {name}', { name: c.tenant })}
                  sub={sub}
                  chevron={Chevron}
                />
              );
            })}
            {of('claim').map((p) => {
              const a = byId.get(p.apartment_id)!;
              return (
                <AttentionRow key={`claim-${p.payment_id}`} to={`/owner/apartments/${a.id}`} icon={Wallet} tone="warn" title={t('{name} sent proof of payment for {month}', { name: p.tenant, month: monthLabel(lang, p.due!) })} sub={`${aptTitle(t, a)} · ${t(a.area_short)} · ${money(lang, p.amount!)} · ${t('Check it and approve')}`} chevron={Chevron} />
              );
            })}
            {of('late').map((p) => {
              const a = byId.get(p.apartment_id)!;
              return (
                <AttentionRow key={p.payment_id} to={`/owner/apartments/${a.id}`} icon={AlertTriangle} tone="danger" title={t('{name} is {n} days late', { name: p.tenant, n: -daysUntil(p.due!) })} sub={`${aptTitle(t, a)} · ${t(a.area_short)} · ${money(lang, p.amount!)}`} chevron={Chevron} />
              );
            })}
            {of('due').map((p) => {
              const a = byId.get(p.apartment_id)!;
              return (
                <AttentionRow key={p.payment_id} to={`/owner/apartments/${a.id}`} icon={Wallet} tone="warn" title={t('Rent due {d} from {name}', { d: dateLabel(lang, p.due!), name: p.tenant })} sub={`${aptTitle(t, a)} · ${t(a.area_short)} · ${money(lang, p.amount!)}`} chevron={Chevron} />
              );
            })}
            {of('lease').map((c) => {
              const a = byId.get(c.apartment_id)!;
              return (
                <AttentionRow key={c.contract_id} to={`/owner/apartments/${a.id}`} icon={CalendarClock} tone="warn" title={t('Lease ends in {n} days', { n: daysUntil(c.end!) })} sub={`${aptTitle(t, a)} · ${c.tenant} · ${t('Renew or relist')}`} chevron={Chevron} />
              );
            })}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <div className="mb-3 flex items-center gap-3">
          <h2 className="flex-1 text-h2">{t('My apartments')}</h2>
          <Link to="/owner/apartments/new" className="inline-flex items-center gap-1 text-body font-semibold text-accent sm:hidden">
            <Plus className="h-4 w-4" aria-hidden />
            {t('Add')}
          </Link>
        </div>
        {total === 0 ? (
          <EmptyState icon={Building2} title="List your first apartment" sub="It takes about five minutes. We assign a property manager as soon as you publish." action={<ButtonLink to="/owner/apartments/new" icon={Plus}>{t('Add apartment')}</ButtonLink>} />
        ) : (
          <>
            <div role="tablist" aria-label={t('Filter apartments')} className="mb-4 flex gap-2 overflow-x-auto pb-1">
              {([['all', 'All'], ...GROUPS] as [Phase | 'all', string][]).map(([key, label]) => {
                const n = key === 'all' ? total : counts[key];
                if (key !== 'all' && n === 0) return null;
                const on = filter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setFilter(key)}
                    className={cx('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-body', on ? 'border-accent bg-accent font-semibold text-white' : 'border-border bg-card font-medium text-ink hover:bg-surface-alt')}
                  >
                    {key !== 'all' && <span className={cx('h-2 w-2 rounded-full', on ? 'bg-white' : PHASE_DOT[key])} />}
                    {t(label)}
                    <span className={cx('rounded-full px-1.5 text-tiny font-bold', on ? 'bg-white/20' : 'bg-bg text-muted')}>{n}</span>
                  </button>
                );
              })}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {page.items.map(({ apartment: a, phase: ph }) => {
                  const [label, tone] = ph === 'draft' && a.status === 'paused' ? (['Paused', 'neutral'] as [string, Tone]) : PHASE_LABEL[ph];
                  return <ApartmentCard key={a.id} a={a} to={`/owner/apartments/${a.id}`} label={{ text: t(label), tone }} viewTo={a.status !== 'draft' ? `/owner/apartments/${a.id}/preview` : undefined} />;
                })}
            </div>
            <LoadMore list={page} />
          </>
        )}
      </section>
    </>
  );
}

function AttentionRow({ to, icon: Icon, tone, title, sub, chevron: Chevron }: { to: string; icon: typeof Wallet; tone: 'danger' | 'warn'; title: string; sub: string; chevron: typeof Wallet }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 rounded-card bg-card p-4 hover:bg-surface-alt">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone === 'danger' ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-warning'}`}>
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-ink">{title}</span>
          <span className="block truncate text-small text-muted">{sub}</span>
        </span>
        <Chevron className="h-5 w-5 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

