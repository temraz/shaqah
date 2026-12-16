// Money breakdowns with an icon per line: what a tenant pays to move in, and what an owner receives at signing.
import type { LucideIcon } from 'lucide-react';
import { BadgePercent, HandCoins, ShieldCheck, Wallet } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { money } from '@/lib/format';
import type { Apartment } from '@/api/types';

export const MONTHS_PER_PAYMENT: Record<string, number> = { Monthly: 1, 'Every 3 months': 3, 'Every 6 months': 6, Yearly: 12 };

export interface MoneyLine {
  icon: LucideIcon;
  label: string;
  sub?: string;
  amount: number;
  minus?: boolean;
}

const TONE = 'bg-card text-accent';

export function MoneyBreakdown({ title, lines, totalLabel, total, foot, className }: { title: string; lines: MoneyLine[]; totalLabel: string; total: number; foot?: string; className?: string }) {
  const { lang } = useT();
  return (
    <div className={cx('rounded-input bg-surface-alt p-4', className)}>
      <p className="text-small font-semibold text-label">{title}</p>
      <ul className="mt-3 space-y-3">
        {lines.map((l, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.06)]', l.minus ? 'bg-card text-danger' : TONE)}>
              <l.icon className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body text-ink">{l.label}</span>
              {l.sub && <span className="block text-tiny text-muted">{l.sub}</span>}
            </span>
            <span className={cx('shrink-0 pt-1 text-body font-semibold', l.minus && 'text-danger')}>{(l.minus ? '−' : '') + money(lang, l.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
        <span className="flex items-center gap-2 text-body font-bold">
          <HandCoins className="h-5 w-5 text-accent" aria-hidden />
          {totalLabel}
        </span>
        <span className="text-[18px] font-bold text-accent-deep">{money(lang, total)}</span>
      </div>
      {foot && <p className="mt-2 text-tiny text-muted">{foot}</p>}
    </div>
  );
}

const everyLabel = (payEvery: string) => (payEvery === 'Monthly' || !payEvery ? 'every month' : payEvery.toLowerCase());

/** What the owner receives when the lease is signed (first payment + deposit − Shaqah's owner commission),
 *  as one compact strip inside the apartment card. */
export function OwnerPayout({ a, pct, className }: { a: Apartment; pct: number; className?: string }) {
  const { t, lang } = useT();
  const rent = a.rent ?? 0;
  const months = MONTHS_PER_PAYMENT[a.pay_every] ?? 1;
  const first = rent * months;
  const deposit = rent * a.deposit_months;
  const commission = Math.round((rent * 12 * pct) / 100);
  const tiles: { icon: LucideIcon; label: string; amount: string; sub: string; tone?: 'minus' | 'total' }[] = [
    { icon: Wallet, label: t(months === 1 ? 'First month rent' : 'First payment ({n} months)', { n: months }), amount: money(lang, first), sub: t('Paid at signing') },
    { icon: ShieldCheck, label: t('Deposit ({n} months)', { n: a.deposit_months }), amount: money(lang, deposit), sub: t('Refundable to the tenant at the end') },
    { icon: BadgePercent, label: t('Platform commission'), amount: '−' + money(lang, commission), sub: t('{p}% of a year’s rent', { p: pct }), tone: 'minus' },
    { icon: HandCoins, label: t('You receive at signing'), amount: money(lang, first + deposit - commission), sub: t('Then {x} {every}', { x: money(lang, first), every: t(everyLabel(a.pay_every)) }), tone: 'total' },
  ];
  return (
    <div className={className}>
      <p className="mb-2 text-small font-semibold text-label">{t('What you receive when the lease is signed')}</p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tiles.map((x) => (
          <div key={x.label} className={cx('flex items-center gap-2.5 rounded-tile px-3 py-2.5', x.tone === 'total' ? 'bg-accent-soft' : 'bg-surface-alt')}>
            <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card', x.tone === 'minus' ? 'text-danger' : 'text-accent')}>
              <x.icon className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-tiny text-muted">{x.label}</span>
              <span className={cx('block text-body font-bold', x.tone === 'minus' ? 'text-danger' : x.tone === 'total' ? 'text-accent-deep' : 'text-ink')}>{x.amount}</span>
              <span className="block truncate text-tiny text-muted">{x.sub}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
