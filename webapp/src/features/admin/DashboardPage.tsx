// Admin dashboard: what needs attention, headline numbers vs the previous period, 12-period trends,
// the deal pipeline, the property managers and the areas.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Clock3, FileSignature, Minus, UserCheck, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { money, num } from '@/lib/format';
import { Card, LoadingView, Tabs } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { get } from '@/api/client';

type Period = 'week' | 'month';

interface Window {
  new_listings: number;
  visit_requests: number;
  deals_opened: number;
  deals_won: number;
  leases_signed: number;
  commission: number;
  rent_collected: number;
  new_owners: number;
  new_tenants: number;
}

interface Bucket {
  start: string;
  visits: number;
  deals_won: number;
  leases: number;
  commission: number;
  rent: number;
  listings: number;
}

interface Dashboard {
  period: Period;
  days: number;
  current: Window;
  previous: Window;
  trend: Bucket[];
  now: {
    listed: number;
    rented: number;
    awaiting_broker: number;
    paused: number;
    active_leases: number;
    occupancy_pct: number;
    late_payments: number;
    late_amount: number;
    claims_waiting: number;
    drafts_waiting_owner: number;
    open_deals: number;
    new_requests: number;
    owners: number;
    tenants: number;
    brokers: number;
    avg_rent: number;
  };
  pipeline: { requests: number; visit_scheduled: number; visited: number; negotiating: number; won: number; lost: number };
  team: { name: string; apartments: number; open_deals: number; won: number; commission: number }[];
  areas: { area: string; apartments: number; avg_rent: number; rented: number }[];
}

/** Compact number for axis labels: 12,500 → 12.5k. */
const short = (v: number) => (v >= 1_000_000 ? `${+(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(v));

export function DashboardPage() {
  const { t } = useT();
  const [period, setPeriod] = useState<Period>('week');
  const q = useQuery({ queryKey: ['admin-dashboard', period], queryFn: () => get<Dashboard>(`/admin/dashboard?period=${period}`), placeholderData: (p) => p });
  const d = q.data;
  return (
    <>
      <PageHeader
        title={t('Dashboard')}
        sub={t('Everything important on Shaqah, compared with the period before.')}
        actions={
          <Tabs
            label={t('Period')}
            value={period}
            onChange={setPeriod}
            tabs={[
              { value: 'week', label: 'Last 7 days' },
              { value: 'month', label: 'Last 30 days' },
            ]}
          />
        }
      />
      {!d ? <LoadingView /> : <Body d={d} />}
    </>
  );
}

function Body({ d }: { d: Dashboard }) {
  const { t, lang } = useT();
  const vs = t(d.period === 'week' ? 'vs the 7 days before' : 'vs the 30 days before');
  const n = d.now;
  const alerts: { icon: LucideIcon; tone: 'danger' | 'warn'; text: string; to?: string }[] = [];
  if (n.awaiting_broker) alerts.push({ icon: UserCheck, tone: 'warn', text: t('{n} apartments are waiting for a property manager', { n: n.awaiting_broker }), to: '/admin/managers' });
  if (n.late_payments) alerts.push({ icon: AlertTriangle, tone: 'danger', text: t('{n} rent payments are late · {x}', { n: n.late_payments, x: money(lang, n.late_amount) }) });
  if (n.claims_waiting) alerts.push({ icon: Wallet, tone: 'warn', text: t('{n} payment proofs are waiting for owners', { n: n.claims_waiting }) });
  if (n.drafts_waiting_owner) alerts.push({ icon: FileSignature, tone: 'warn', text: t('{n} contracts are waiting for owner approval', { n: n.drafts_waiting_owner }) });
  if (n.new_requests) alerts.push({ icon: Clock3, tone: 'warn', text: t('{n} visit requests are not taken yet', { n: n.new_requests }) });

  const kpis: { label: string; key: keyof Window; money?: boolean }[] = [
    { label: 'Commission collected', key: 'commission', money: true },
    { label: 'Rent collected', key: 'rent_collected', money: true },
    { label: 'Leases signed', key: 'leases_signed' },
    { label: 'Deals closed', key: 'deals_won' },
    { label: 'Visit requests', key: 'visit_requests' },
    { label: 'Deals opened', key: 'deals_opened' },
    { label: 'New listings', key: 'new_listings' },
    { label: 'New tenants', key: 'new_tenants' },
  ];
  const loc = lang === 'ar' ? 'ar-EG' : 'en-GB';
  const axis = (b: Bucket) => new Date(b.start).toLocaleDateString(loc, d.period === 'month' ? { month: 'short' } : { day: 'numeric', month: 'short' });
  const label = (b: Bucket) => {
    const dt = new Date(b.start);
    return d.period === 'month'
      ? dt.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { month: 'short', year: '2-digit' })
      : t('Week of {d}', { d: dt.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short' }) });
  };

  return (
    <div className="space-y-6">
      {alerts.length > 0 && (
        <section aria-label={t('Needs attention')} className="grid gap-2 md:grid-cols-2">
          {alerts.map((a, i) => {
            const cls = cx('flex items-center gap-3 rounded-card p-3.5', a.tone === 'danger' ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-warning', a.to && 'hover:opacity-90');
            const body = (
              <>
                <a.icon className="h-5 w-5 shrink-0" aria-hidden />
                <span className="text-body font-semibold">{a.text}</span>
              </>
            );
            return a.to ? (
              <Link key={i} to={a.to} className={cls}>
                {body}
              </Link>
            ) : (
              <div key={i} className={cls}>
                {body}
              </div>
            );
          })}
        </section>
      )}

      <section aria-label={t('Key numbers')}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <Kpi key={k.key} label={t(k.label)} value={d.current[k.key]} prev={d.previous[k.key]} fmt={(v) => (k.money ? money(lang, v) : num(v))} vs={vs} />
          ))}
        </div>
      </section>

      <section aria-label={t('Right now')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-small text-muted">{t('Occupancy')}</p>
          <p className="mt-1 text-[24px] font-bold text-ink">{Math.round(n.occupancy_pct)}%</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-track" role="img" aria-label={t('{r} rented of {n}', { r: n.rented, n: n.rented + n.listed })}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, n.occupancy_pct)}%` }} />
          </div>
          <p className="mt-1.5 text-tiny text-muted">{t('{r} rented of {n}', { r: n.rented, n: n.rented + n.listed })}</p>
        </Card>
        <Snapshot label={t('Active leases')} value={num(n.active_leases)} sub={t('{n} open deals', { n: n.open_deals })} />
        <Snapshot label={t('Average rent')} value={money(lang, n.avg_rent)} sub={t('Listed and rented apartments')} />
        <Snapshot label={t('Users')} value={num(n.owners + n.tenants + n.brokers)} sub={t('{o} owners · {t} tenants · {b} managers', { o: n.owners, t: n.tenants, b: n.brokers })} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <ChartCard title={t('Commission collected')} sub={t(d.period === 'week' ? 'Last 12 weeks' : 'Last 12 months')} data={d.trend.map((b) => ({ label: label(b), axis: axis(b), value: b.commission }))} fmt={(v) => money(lang, v)} />
        <ChartCard title={t('Rent collected')} sub={t(d.period === 'week' ? 'Last 12 weeks' : 'Last 12 months')} data={d.trend.map((b) => ({ label: label(b), axis: axis(b), value: b.rent }))} fmt={(v) => money(lang, v)} />
        <ChartCard title={t('Visit requests')} sub={t(d.period === 'week' ? 'Last 12 weeks' : 'Last 12 months')} data={d.trend.map((b) => ({ label: label(b), axis: axis(b), value: b.visits }))} fmt={num} />
        <ChartCard title={t('Leases signed')} sub={t(d.period === 'week' ? 'Last 12 weeks' : 'Last 12 months')} data={d.trend.map((b) => ({ label: label(b), axis: axis(b), value: b.leases }))} fmt={num} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-h2">{t('Deal pipeline')}</h2>
          <p className="text-small text-muted">{t('Where every tenant is right now')}</p>
          <HBars
            className="mt-4"
            rows={[
              { label: t('New requests'), value: d.pipeline.requests },
              { label: t('Visit scheduled'), value: d.pipeline.visit_scheduled },
              { label: t('Visited'), value: d.pipeline.visited },
              { label: t('Negotiating'), value: d.pipeline.negotiating },
              { label: t('Won'), value: d.pipeline.won },
            ]}
            fmt={num}
          />
          <p className="mt-3 text-small text-muted">{t('{n} lost so far', { n: d.pipeline.lost })}</p>
        </Card>
        <Card className="p-5">
          <h2 className="text-h2">{t('Areas')}</h2>
          <p className="text-small text-muted">{t('Listed and rented apartments, with the average rent')}</p>
          {d.areas.length === 0 ? (
            <p className="mt-4 text-body text-muted">{t('No apartments yet.')}</p>
          ) : (
            <HBars className="mt-4" rows={d.areas.map((a) => ({ label: t(a.area), value: a.apartments, note: t('avg {x}', { x: money(lang, a.avg_rent) }) }))} fmt={num} />
          )}
        </Card>
      </section>

      <Card className="p-5">
        <h2 className="text-h2">{t('Property managers')}</h2>
        <p className="text-small text-muted">{t('Deals closed and commission in the selected period')}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-body">
            <thead>
              <tr className="border-b border-line text-small text-muted">
                <th className="py-2 text-start font-semibold">{t('Name')}</th>
                <th className="py-2 text-end font-semibold">{t('Apartments')}</th>
                <th className="py-2 text-end font-semibold">{t('Open deals')}</th>
                <th className="py-2 text-end font-semibold">{t('Closed')}</th>
                <th className="py-2 text-end font-semibold">{t('Commission')}</th>
              </tr>
            </thead>
            <tbody>
              {d.team.map((m) => (
                <tr key={m.name} className="border-b border-line last:border-0">
                  <td className="py-2.5 font-semibold">{m.name}</td>
                  <td className="py-2.5 text-end">{num(m.apartments)}</td>
                  <td className="py-2.5 text-end">{num(m.open_deals)}</td>
                  <td className="py-2.5 text-end">{num(m.won)}</td>
                  <td className="py-2.5 text-end font-semibold">{money(lang, m.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** A headline number with its change against the previous period (arrow + text, not color alone). */
function Kpi({ label, value, prev, fmt, vs }: { label: string; value: number; prev: number; fmt: (v: number) => string; vs: string }) {
  const { t } = useT();
  const diff = value - prev;
  const pct = prev > 0 ? Math.round((diff / prev) * 100) : null;
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  const tone = diff > 0 ? 'text-success' : diff < 0 ? 'text-danger' : 'text-muted';
  return (
    <Card className="p-4">
      <p className="text-small text-muted">{label}</p>
      <p className="mt-1 text-[24px] font-bold leading-tight text-ink">{fmt(value)}</p>
      <p className={cx('mt-1.5 flex flex-wrap items-center gap-1 text-tiny font-semibold', tone)}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        <span className={pct !== null && diff !== 0 ? 'ltr' : ''}>{diff === 0 ? t('No change') : pct === null ? t('New: was 0') : `${pct > 0 ? '+' : ''}${pct}%`}</span>
        <span className="font-normal text-muted">
          {vs} ({fmt(prev)})
        </span>
      </p>
    </Card>
  );
}

function Snapshot({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="p-4">
      <p className="text-small text-muted">{label}</p>
      <p className="mt-1 text-[24px] font-bold leading-tight text-ink">{value}</p>
      <p className="mt-1.5 text-tiny text-muted">{sub}</p>
    </Card>
  );
}

/** A 12-period column chart: one hue, the latest period in full strength, a hover tooltip on every column. */
function ChartCard({ title, sub, data, fmt }: { title: string; sub: string; data: { label: string; axis: string; value: number }[]; fmt: (v: number) => string }) {
  const { t } = useT();
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 180;
  const pad = { top: 12, bottom: 22, left: 4, right: 4 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = (W - pad.left - pad.right) / data.length;
  const bw = Math.max(6, step - 10);
  const y = (v: number) => pad.top + (H - pad.top - pad.bottom) * (1 - v / max);
  const total = data.reduce((s, d) => s + d.value, 0);
  const last = data[data.length - 1];
  const shown = hover ?? data.length - 1;
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-title">{title}</h2>
          <p className="text-small text-muted">{sub}</p>
        </div>
        <div className="text-end">
          <div className="text-[18px] font-bold text-ink">{fmt(data[shown]?.value ?? 0)}</div>
          <div className="text-tiny text-muted">{data[shown]?.label}</div>
        </div>
      </div>
      <div className="relative mt-3" dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label={`${title}: ${data.map((d) => `${d.label} ${fmt(d.value)}`).join(', ')}`} onMouseLeave={() => setHover(null)}>
          <line x1={pad.left} x2={W - pad.right} y1={y(max)} y2={y(max)} stroke="#E6E6E6" strokeDasharray="3 4" />
          <text x={W - pad.right} y={y(max) - 3} textAnchor="end" fontSize="11" fill="#50555B">
            {short(max)}
          </text>
          <line x1={pad.left} x2={W - pad.right} y1={H - pad.bottom} y2={H - pad.bottom} stroke="#DCDCDC" />
          {data.map((d, i) => {
            const x = pad.left + i * step + (step - bw) / 2;
            const top = y(d.value);
            const h = H - pad.bottom - top;
            const isLast = i === data.length - 1;
            return (
              <g key={i} onMouseEnter={() => setHover(i)}>
                <rect x={pad.left + i * step} y={pad.top} width={step} height={H - pad.top - pad.bottom} fill="transparent" />
                {d.value > 0 && <path d={`M${x},${H - pad.bottom} v${-Math.max(0, h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${Math.max(0, h - 4)} z`} fill="#2D6F87" opacity={hover === i || (hover === null && isLast) ? 1 : 0.45} />}
                {(i === 0 || isLast || i === Math.floor(data.length / 2)) && (
                  <text x={i === 0 ? pad.left : isLast ? W - pad.right : x + bw / 2} y={H - 6} textAnchor={i === 0 ? 'start' : isLast ? 'end' : 'middle'} fontSize="11" fill="#50555B">
                    {d.axis}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="mt-1 text-tiny text-muted">
        {t('Total {x}', { x: fmt(total) })} · {t('Latest {x}', { x: fmt(last?.value ?? 0) })}
      </p>
    </Card>
  );
}

/** Horizontal bars for a ranked list (one hue, value labels in text color). */
function HBars({ rows, fmt, className }: { rows: { label: string; value: number; note?: string }[]; fmt: (v: number) => string; className?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={cx('space-y-2.5', className)}>
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-2 text-small">
            <span className="truncate text-ink">{r.label}</span>
            <span className="shrink-0 font-semibold text-ink">
              {fmt(r.value)}
              {r.note && <span className="ms-1.5 font-normal text-muted">{r.note}</span>}
            </span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-alt">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 6 : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

