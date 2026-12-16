// Broker: visit requests on assigned apartments, the opportunity pipeline, and each deal.
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock, Building2, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, Clock3, FileSignature, Handshake, MessageSquarePlus, Phone, UserRound } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { dateLabel, digitsOnly, money, num, perMonth } from '@/lib/format';
import { Avatar, Badge, Button, Card, EmptyState, Input, KeyValue, LoadingView, Pill, Textarea, useToast } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { get, patch, post } from '@/api/client';
import { useAct } from '@/api/hooks';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import { ApartmentCard, Cover, Facts, StatusPill, aptTitle } from '@/features/shared/apartment';
import { STAGES, type Apartment, type Board, type Contact, type Stage, type Visit } from '@/api/types';
import { StagePill, useNoteText } from './stage';
import { CommissionProofNote, WinDealModal } from './WinDeal';
import { ContractButton, LostDeals, LostDialog, OpportunityBoard, TakeOverModal, useDeal, type DealData } from './Board';

type MyApartment = { apartment: Apartment; new_requests: number; opportunities: number; owner_name: string };
const useBrokerApartment = (id?: string) =>
  useQuery({ queryKey: ['broker-apartment', id], queryFn: () => get<{ apartment: Apartment; owner: Contact | null; board: Board }>(`/broker/apartments/${id}`), enabled: !!id });

export function OpportunityPage() {
  const { id } = useParams();
  const q = useDeal(id);
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to="/broker" replace />;
  return <Deal d={q.data} />;
}

function Deal({ d }: { d: DealData }) {
  const { t, lang } = useT();
  const toast = useToast();
  const act = useAct();
  const [note, setNote] = useState('');
  const noteText = useNoteText();
  const [losing, setLosing] = useState(false);
  const { opportunity: o, apartment: a } = d;
  const [offer, setOfferText] = useState(o.offered_rent ? num(o.offered_rent) : '');
  const tenant = { name: o.tenant_name, phone: o.tenant_phone };
  const owner = d.owner ?? { name: '', phone: '' };
  const visit = o.visit_date ? { date: o.visit_date, slot: o.visit_slot } : null;
  const [winning, setWinning] = useState(false);
  const setStage = (stage: Stage) =>
    stage === 'Won' && !o.commission_proof
      ? setWinning(true)
      : act.mutate(() => patch(`/opportunities/${o.id}`, { stage }), {
          onSuccess: () => o.commission_proof && stage !== 'Won' && toast(t('Moved to {s}. The commission proof was removed; it is asked again when the deal closes.', { s: t(stage) })),
        });
  const idx = STAGES.indexOf(o.stage);
  const flow = STAGES.filter((s) => s !== 'Lost');

  return (
    <>
      <PageHeader back={`/broker/apartments/${a.id}`} title={tenant.name} sub={`${aptTitle(t, a)} · ${t(a.area_name)}`} actions={<StagePill stage={o.stage} />} />
      <Card className="mb-5 p-5">
        <ol className="flex items-center gap-1.5 overflow-x-auto" aria-label={t('Stage')}>
          {flow.map((s, i) => {
            const done = o.stage !== 'Lost' && i <= idx;
            return (
              <li key={s} className="flex min-w-[110px] flex-1 flex-col gap-1.5">
                <span className={cx('h-1.5 rounded-full', done ? 'bg-accent' : 'bg-track')} />
                <span className={cx('text-small', s === o.stage ? 'font-semibold text-ink' : 'text-muted')}>{t(s)}</span>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {o.stage !== 'Won' && o.stage !== 'Lost' && idx < flow.length - 1 && (
            <Button size="md" onClick={() => setStage(flow[idx + 1])}>
              {t('Move to {s}', { s: t(flow[idx + 1]) })}
            </Button>
          )}
          <ContractButton o={o} />
          {o.stage !== 'Lost' && o.stage !== 'Won' && (
            <Button size="md" variant="danger" onClick={() => setLosing(true)}>
              {t('Mark as lost')}
            </Button>
          )}
          {(o.stage === 'Won' || o.stage === 'Lost') && (
            <Button size="md" variant="secondary" onClick={() => setStage('Negotiating')}>
              {t('Reopen')}
            </Button>
          )}
        </div>
        {o.stage === 'Lost' && o.lost_reason && <p className="mt-3 text-small text-muted">{t('Lost: {r}', { r: o.lost_reason })}</p>}
        {o.commission_proof && (
          <div className="mt-3">
            <CommissionProofNote p={o.commission_proof} />
          </div>
        )}
        <LostDialog o={losing ? o : null} onClose={() => setLosing(false)} />
        {winning && <WinDealModal o={o} onClose={() => setWinning(false)} />}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-h2">{t('Offer')}</h2>
            <p className="mt-1 text-small text-muted">{t('Asking {x}', { x: perMonth(lang, a.rent ?? 0) })}</p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = digitsOnly(offer) ? Number(digitsOnly(offer)) : null;
                act.mutate(() => patch(`/opportunities/${o.id}`, n ? { offered_rent: n } : { clear_offer: true }), { onSuccess: () => toast(t('Offer saved')) });
              }}
            >
              <Input className="flex-1" inputMode="numeric" ltr prefix="EGP" value={offer} onChange={(e) => setOfferText(digitsOnly(e.target.value) ? num(Number(digitsOnly(e.target.value))) : '')} aria-label={t('Tenant offer per month')} placeholder={num(a.rent ?? 0)} />
              <Button type="submit" variant="secondary">
                {t('Save')}
              </Button>
            </form>
          </Card>
          <Card className="p-5">
            <h2 className="text-h2">{t('Notes')}</h2>
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!note.trim()) return;
                act.mutate(() => post(`/opportunities/${o.id}/notes`, { text: note.trim() }), { onSuccess: () => setNote('') });
              }}
            >
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('What happened: a call, the visit, what they asked for')} aria-label={t('New note')} />
              <Button type="submit" size="md" icon={MessageSquarePlus}>
                {t('Add note')}
              </Button>
            </form>
            <ol className="mt-4 space-y-3 border-s-2 border-line ps-4">
              {[...o.notes].reverse().map((n, i) => (
                <li key={i}>
                  <div className="text-small text-muted">{dateLabel(lang, n.at)}</div>
                  <div className="text-body">{noteText(n.text)}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <aside className="space-y-4">
          <Card className="p-5">
            <p className="text-small font-semibold text-muted">{t('Tenant')}</p>
            <div className="mt-2 flex items-center gap-3">
              <Avatar name={tenant.name} size={40} />
              <div className="min-w-0 flex-1">
                <div className="text-body font-semibold">{tenant.name}</div>
                <a href={`tel:${tenant.phone}`} className="ltr inline-flex items-center gap-1 text-small text-accent">
                  <Phone className="h-3.5 w-3.5" aria-hidden />
                  {tenant.phone}
                </a>
              </div>
            </div>
            {visit && (
              <div className="mt-3 flex items-center gap-2 rounded-input bg-surface-alt p-3 text-small">
                <CalendarCheck className="h-4 w-4 text-accent" aria-hidden />
                {t('Visit {d}', { d: `${dateLabel(lang, visit.date)} · ${t(visit.slot)}` })}
              </div>
            )}
          </Card>
          <Card className="overflow-hidden !p-0">
            <Cover a={a} className="aspect-[16/9] w-full" />
            <div className="p-5">
              <div className="text-title">{aptTitle(t, a)}</div>
              <p className="text-small text-muted">
                {t(a.area_name)} · {a.address}
              </p>
              <Facts a={a} className="mt-2" />
              <div className="mt-3 divide-y divide-line">
                <KeyValue k={t('Owner')} v={owner.name} />
                <KeyValue k={t('Asking rent')} v={money(lang, a.rent ?? 0)} />
                <KeyValue k={t('Minimum contract')} v={t(a.min_contract)} />
              </div>
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}

export function BrokerApartmentsPage() {
  const { t } = useT();
  const q = useInfiniteList<MyApartment>(['broker-apartments'], '/broker/apartments');
  if (q.isLoading) return <LoadingView />;
  const mine = q.items;
  return (
    <>
      <PageHeader title={t('My apartments')} sub={t('Apartments Shaqah assigned to you.')} />
      <BrokerAttention />
      {mine.length > 0 && <h2 className="mb-3 mt-8 text-h2">{t('Apartments')}</h2>}
      {mine.length === 0 ? (
        <EmptyState icon={Building2} title="No apartments assigned yet" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map(({ apartment: a, new_requests: n, opportunities, owner_name }) => (
            <div key={a.id}>
              <ApartmentCard
                a={a}
                to={`/broker/apartments/${a.id}`}
                showStatus
                label={n ? { text: t('{n} new requests', { n }), tone: 'warn' as const } : undefined}
              />
              <div className="mt-2 flex items-center gap-2 px-1 text-small text-muted">
                <UserRound className="h-4 w-4" aria-hidden />
                {t('Owner: {name}', { name: owner_name })}
                <Pill className="ms-auto">{t('{n} opportunities', { n: opportunities })}</Pill>
              </div>
            </div>
          ))}
        </div>
      )}
      <LoadMore list={q} />
    </>
  );
}

/** One assigned apartment: compact details on top, its deal board underneath. */
export function BrokerApartmentPage() {
  const { id } = useParams();
  const { t, lang } = useT();
  const q = useBrokerApartment(id);
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to="/broker" replace />;
  const { apartment: a, board } = q.data;
  const owner = q.data.owner ?? { name: '', phone: '' };
  const opps = board.opportunities;
  const requests = board.requests.length;
  return (
    <>
      <PageHeader back="/broker" title={aptTitle(t, a)} sub={t(a.area_name)} />
      <Card className="flex flex-col gap-4 p-4 md:flex-row md:items-center">
        <Cover a={a} className="h-32 w-full shrink-0 rounded-tile md:h-28 md:w-44" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-h2 text-accent-deep">{a.rent ? perMonth(lang, a.rent) : '—'}</span>
            <StatusPill status={a.status} />
            {a.furnishing && <Pill>{t(a.furnishing)}</Pill>}
          </div>
          <p className="mt-1 truncate text-small text-muted">
            {a.address} · {t(a.area_name)}
          </p>
          <Facts a={a} className="mt-2" />
          <p className="mt-2 text-small text-muted">
            {t('Deposit')}: {t(a.deposit_months === 1 ? '1 month' : '{n} months', { n: a.deposit_months })} · {t('Minimum contract')}: {t(a.min_contract)} · {t('Available from')}: {dateLabel(lang, a.available_from)}
          </p>
        </div>
        <div className="flex shrink-0 flex-row gap-3 border-line md:w-56 md:flex-col md:border-s md:ps-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Avatar name={owner.name} size={36} />
            <div className="min-w-0">
              <div className="text-tiny text-muted">{t('Owner')}</div>
              <div className="truncate text-body font-semibold">{owner.name}</div>
              <a href={`tel:${owner.phone}`} className="ltr text-small text-accent">
                {owner.phone}
              </a>
            </div>
          </div>
          <div className="flex gap-2 text-center">
            <div className="flex-1 rounded-button bg-warning-bg px-2 py-1.5">
              <div className="text-[16px] font-bold text-warning">{requests}</div>
              <div className="text-tiny text-warning">{t('New requests')}</div>
            </div>
            <div className="flex-1 rounded-button bg-accent-soft px-2 py-1.5">
              <div className="text-[16px] font-bold text-accent-deep">{opps.filter((o) => o.stage !== 'Won' && o.stage !== 'Lost').length}</div>
              <div className="text-tiny text-accent-deep">{t('Open opportunities')}</div>
            </div>
          </div>
        </div>
      </Card>
      <div className="mb-3 mt-6 flex items-center gap-3">
        <h2 className="flex-1 text-h2">{t('Opportunities')}</h2>
        <Link to={`/broker/apartments/${a.id}/preview`} className="text-small font-semibold text-accent hover:underline">
          {t('See the public listing')}
        </Link>
      </div>
      <OpportunityBoard board={board} lostTo={`/broker/apartments/${a.id}/lost`} />
    </>
  );
}

export function LostPage() {
  const { id } = useParams();
  const { t } = useT();
  const q = useBrokerApartment(id);
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to="/broker" replace />;
  const a = q.data.apartment;
  return (
    <>
      <PageHeader back={`/broker/apartments/${a.id}`} title={t('Lost deals')} sub={`${aptTitle(t, a)} · ${t(a.area_name)}`} />
      <LostDeals board={q.data.board} apartment={a} />
    </>
  );
}

type Urgent = { key: string; tone: 'danger' | 'warn' | 'info'; icon: typeof Handshake; title: string; sub: string; to?: string; action?: React.ReactNode; rank: number };

/** The broker's urgent actions across all his apartments, most urgent first. */
interface AttentionItem {
  kind: 'request' | 'visit_soon' | 'contract_to_finish' | 'contract_waiting_owner' | 'idle_deal';
  apartment_id: string;
  tenant: string;
  visit_id?: string;
  contract_id?: string;
  opportunity_id?: string;
  date?: string;
  slot?: string;
  note?: string;
  phone?: string;
  waited_days?: number;
  in_days?: number;
  owner?: string;
  apartment?: Apartment;
  missing?: number;
  stage?: string;
  idle_days?: number;
}

function BrokerAttention() {
  const { t, lang, ar } = useT();
  const q = useQuery({ queryKey: ['broker-attention'], queryFn: () => get<AttentionItem[]>('/broker/attention') });
  const [taking, setTaking] = useState<Visit | null>(null);
  const Chevron = ar ? ChevronLeft : ChevronRight;
  const byId = new Map((q.data ?? []).map((x) => [x.apartment_id, x.apartment]));
  const where = (aid: string) => {
    const a = byId.get(aid);
    return a ? `${aptTitle(t, a)} · ${t(a.area_short)}` : '';
  };
  const items: Urgent[] = [];
  for (const [n, x] of (q.data ?? []).entries()) {
    const rank = n;
    if (x.kind === 'request') {
      const waited = x.waited_days ?? 0;
      const v = { id: x.visit_id!, apartment_id: x.apartment_id, date: x.date!, slot: x.slot!, note: x.note ?? '', status: 'new' } as Visit;
      items.push({
        key: `req-${x.visit_id}`,
        tone: waited >= 2 ? 'danger' : 'warn',
        icon: CalendarDays,
        title: t('{name} wants to visit', { name: x.tenant }),
        sub: `${where(x.apartment_id)} · ${dateLabel(lang, x.date!)} · ${t(x.slot!)} · ${waited ? t('Waiting {n} days', { n: waited }) : t('New today')}`,
        action: (
          <Button size="sm" icon={Handshake} onClick={() => setTaking(v)}>
            {t('Take over')}
          </Button>
        ),
        rank,
      });
    } else if (x.kind === 'visit_soon')
      items.push({
        key: `soon-${x.visit_id}`,
        tone: 'warn',
        icon: CalendarCheck,
        title: t('Visit with {name} {when}', { name: x.tenant, when: t(x.in_days === 0 ? 'today' : 'tomorrow') }),
        sub: `${where(x.apartment_id)} · ${t(x.slot!)}`,
        action: (
          <a href={`tel:${x.phone}`} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-button border border-border px-3 text-small font-semibold text-accent hover:bg-surface-alt">
            <Phone className="h-4 w-4" aria-hidden />
            {t('Call')}
          </a>
        ),
        rank,
      });
    else if (x.kind === 'contract_to_finish')
      items.push({
        key: `draft-${x.contract_id}`,
        tone: 'warn',
        icon: FileSignature,
        title: t('Finish the contract with {name} and send it to the owner', { name: x.tenant }),
        sub: `${where(x.apartment_id)} · ${x.missing ? t('{n} details missing', { n: x.missing }) : t('Ready to send')}`,
        to: `/broker/contracts/${x.contract_id}`,
        rank,
      });
    else if (x.kind === 'contract_waiting_owner')
      items.push({
        key: `wait-${x.contract_id}`,
        tone: 'info',
        icon: Clock3,
        title: t('Waiting for {name} to approve the contract', { name: x.owner ?? '' }),
        sub: `${where(x.apartment_id)} · ${x.tenant}`,
        to: `/broker/contracts/${x.contract_id}`,
        rank,
      });
    else
      items.push({
        key: `idle-${x.opportunity_id}`,
        tone: 'warn',
        icon: AlarmClock,
        title: t('No update on {name} for {n} days', { name: x.tenant, n: x.idle_days ?? 0 }),
        sub: `${where(x.apartment_id)} · ${t(x.stage ?? '')} · ${t('Follow up or mark as lost')}`,
        to: `/broker/apartments/${x.apartment_id}`,
        rank,
      });
  }

  items.sort((a, b) => a.rank - b.rank);
  const tones = { danger: 'bg-danger-bg text-danger', warn: 'bg-warning-bg text-warning', info: 'bg-accent-soft text-accent' };
  if (q.isLoading) return null;
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-h2">
        {t('Needs your attention')}
        {items.length > 0 && <Badge count={items.length} />}
      </h2>
      {items.length === 0 ? (
        <Card>
          <p className="text-body text-muted">{t('Nothing urgent right now.')}</p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {items.map((i) => {
            const body = (
              <>
                <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', tones[i.tone])}>
                  <i.icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold text-ink">{i.title}</span>
                  <span className="block truncate text-small text-muted">{i.sub}</span>
                </span>
              </>
            );
            return (
              <li key={i.key} className="flex items-center gap-3 rounded-card bg-card p-4">
                {i.to ? (
                  <Link to={i.to} className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-80">
                    {body}
                    <Chevron className="h-5 w-5 shrink-0 text-muted" aria-hidden />
                  </Link>
                ) : (
                  <div className="flex min-w-0 flex-1 items-center gap-3">{body}</div>
                )}
                {i.action}
              </li>
            );
          })}
        </ul>
      )}
      <TakeOverModal key={taking?.id} v={taking} onClose={() => setTaking(null)} stay />
    </section>
  );
}
