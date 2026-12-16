// Admin: assign a broker to every published apartment.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, UserCheck } from 'lucide-react';
import { useT } from '@/i18n';
import { dateLabel, perMonth } from '@/lib/format';
import { Avatar, Button, Card, EmptyState, LoadingView, Select, StatTile, Tabs, useToast } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { get, post } from '@/api/client';
import { useAct } from '@/api/hooks';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import { Cover, StatusPill, aptTitle } from '@/features/shared/apartment';
import type { Apartment } from '@/api/types';

type Row = { apartment: Apartment; owner_name: string; broker_name: string | null };
type BrokerRow = { id: string; name: string; phone: string; email: string; apartments: number; opportunities: number; won: number };
type Overview = { waiting: number; listed: number; rented: number; brokers: number };

function AssignRow({ row, brokers }: { row: Row; brokers: BrokerRow[] }) {
  const { t, lang } = useT();
  const toast = useToast();
  const act = useAct();
  const a = row.apartment;
  const [pick, setPick] = useState(a.broker_id ?? brokers[0]?.id ?? '');
  return (
    <li>
      <Card className="flex flex-col gap-4 md:flex-row md:items-center">
        <Cover a={a} className="h-20 w-full rounded-tile md:w-28" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Link to={`/apartments/${a.id}`} className="truncate text-title hover:underline">
              {aptTitle(t, a)}
            </Link>
            <StatusPill status={a.status} />
          </div>
          <p className="truncate text-small text-muted">
            {t(a.area_name)} · {a.rent ? perMonth(lang, a.rent) : '—'}
          </p>
          <p className="text-small text-muted">
            {t('Owner: {name}', { name: row.owner_name })} · {t('Listed {d}', { d: dateLabel(lang, a.created_at) })}
          </p>
        </div>
        <div className="flex gap-2 md:w-80">
          <Select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={t('Property manager')} className="!min-h-[44px] flex-1">
            {brokers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.apartments})
              </option>
            ))}
          </Select>
          <Button
            size="md"
            icon={UserCheck}
            disabled={!pick || pick === a.broker_id}
            loading={act.isPending}
            onClick={() =>
              act.mutate(() => post(`/admin/apartments/${a.id}/assign`, { broker_id: pick }), {
                onSuccess: () => toast(t('{name} is now the property manager', { name: brokers.find((b) => b.id === pick)?.name ?? '' })),
              })
            }
          >
            {t(a.broker_id ? 'Reassign' : 'Assign')}
          </Button>
        </div>
      </Card>
    </li>
  );
}

export function AdminPage() {
  const { t } = useT();
  const [tab, setTab] = useState<'waiting' | 'all' | 'brokers'>('waiting');
  const ov = useQuery({ queryKey: ['admin-overview'], queryFn: () => get<Overview>('/admin/overview') });
  const apts = useInfiniteList<Row>(['admin-apartments', tab], `/admin/apartments${tab === 'waiting' ? '?unassigned=1' : ''}`, { enabled: tab !== 'brokers' });
  const team = useInfiniteList<BrokerRow>(['admin-brokers', 'page'], '/admin/brokers', { enabled: tab === 'brokers' });
  const all = useQuery({ queryKey: ['admin-brokers', 'all'], queryFn: () => get<BrokerRow[]>('/admin/brokers?all=1') });
  if (!ov.data || !all.data) return <LoadingView />;
  const brokers = all.data;
  return (
    <>
      <PageHeader title={t('Property managers and apartments')} sub={t('Every published apartment needs a property manager before tenants can see it.')} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile className="!bg-card !p-4" label={t('Waiting for a property manager')} value={<span className={ov.data.waiting ? 'text-warning' : ''}>{ov.data.waiting}</span>} />
        <StatTile className="!bg-card !p-4" label={t('Listed')} value={ov.data.listed} />
        <StatTile className="!bg-card !p-4" label={t('Rented')} value={ov.data.rented} />
        <StatTile className="!bg-card !p-4" label={t('Property managers')} value={ov.data.brokers} />
      </div>
      <div className="mt-6">
        <Tabs
          label={t('View')}
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'waiting', label: 'Waiting for a property manager', count: ov.data.waiting },
            { value: 'all', label: 'All apartments' },
            { value: 'brokers', label: 'Property managers' },
          ]}
        />
      </div>
      <div className="mt-4">
        {tab === 'brokers' ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {team.items.map((b) => {
              return (
                <li key={b.id}>
                  <Card className="flex items-center gap-3">
                    <Avatar name={b.name} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="text-title">{b.name}</div>
                      <div className="ltr text-small text-muted">{b.phone}</div>
                    </div>
                    <div className="text-end text-small text-muted">
                      <div>{t('{n} apartments', { n: b.apartments })}</div>
                      <div>{t('{n} won of {m}', { n: b.won, m: b.opportunities })}</div>
                    </div>
                  </Card>
                </li>
              );
            })}
            <li className="md:col-span-2">
              <LoadMore list={team} />
            </li>
          </ul>
        ) : apts.isLoading ? (
          <LoadingView />
        ) : apts.items.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Every apartment has a property manager" />
        ) : (
          <ul className="space-y-3">
            {apts.items.map((r) => (
              <AssignRow key={r.apartment.id} row={r} brokers={brokers} />
            ))}
            <li>
              <LoadMore list={apts} />
            </li>
          </ul>
        )}
      </div>
    </>
  );
}
