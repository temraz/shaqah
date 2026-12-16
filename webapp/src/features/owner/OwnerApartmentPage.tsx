// One of the owner's apartments, on one page whatever its state: looking for a tenant (the broker's deal
// board, read-only), contract in progress (the contract on top of the board) or rented (payments and lease).
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock3, Eye, FilePlus2, FileSignature, Pause, Pencil, Play, Send } from 'lucide-react';
import { useT } from '@/i18n';
import { dateLabel, money, perMonth } from '@/lib/format';
import { Avatar, Button, ButtonLink, Card, InfoNote, KeyValue, LoadingView, Pill } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { get, post } from '@/api/client';
import type { Apartment, Board, Contact, Contract, RentPayment } from '@/api/types';
import { Cover, Facts, StatusPill, aptTitle } from '@/features/shared/apartment';
import { OpportunityBoard } from '@/features/broker/Board';
import { ContractBuilder } from '@/features/contracts/ContractBuilder';
import { ContractPanel, useAct } from './RentPages';
import { useConfig } from '@/api/hooks';
import { OwnerPayout } from '@/features/shared/MoneyBreakdown';

interface OwnerApartmentData {
  apartment: Apartment;
  broker: Contact | null;
  missing: string[];
  stats: { views: number; visits: number; deals: number };
  board: Board;
  draft?: { contract: Contract; missing: string[] };
  lease?: { contract: Contract; payments: RentPayment[] };
  past: Contract[];
}

const useOwnerApartment = (id?: string) =>
  useQuery({ queryKey: ['owner-apartment', id], queryFn: () => get<OwnerApartmentData>(`/owner/apartments/${id}`), enabled: !!id });

export function OwnerApartmentPage() {
  const { id } = useParams();
  const { t, lang } = useT();
  const act = useAct();
  const cfg = useConfig();
  const q = useOwnerApartment(id);
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to="/owner" replace />;
  const { apartment: a, broker, stats, board, past } = q.data;
  const contract = q.data.lease?.contract;
  const draft = q.data.draft?.contract;
  const phase = contract ? 'rented' : draft ? 'contract' : a.status === 'draft' ? 'draft' : 'looking';

  return (
    <>
      <PageHeader
        back="/owner"
        title={aptTitle(t, a)}
        sub={a.area_name ? t(a.area_name) : undefined}
        actions={
          <div className="flex gap-2">
            {a.status !== 'draft' && (
              <ButtonLink to={`/owner/apartments/${a.id}/preview`} variant="secondary" icon={Eye} className="!min-h-[44px] !text-body">
                {t('View listing')}
              </ButtonLink>
            )}
            <ButtonLink to={`/owner/apartments/${a.id}/edit/1`} variant="secondary" icon={Pencil} className="!min-h-[44px] !text-body">
              {t('Edit')}
            </ButtonLink>
          </div>
        }
      />

      {/* Compact apartment details */}
      <Card className="p-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <Cover a={a} className="h-32 w-full shrink-0 rounded-tile md:h-28 md:w-44" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-h2 text-accent-deep">{contract ? perMonth(lang, contract.rent) : a.rent ? perMonth(lang, a.rent) : t('Rent not set')}</span>
            <StatusPill status={a.status} />
            {draft && <Pill tone="warn" icon={FileSignature}>{t('Contract draft')}</Pill>}
            {a.furnishing && <Pill>{t(a.furnishing)}</Pill>}
          </div>
          <p className="mt-1 truncate text-small text-muted">{a.address ? `${a.address} · ${t(a.area_name)}` : t('Location not set')}</p>
          <Facts a={a} className="mt-2" />
          <p className="mt-2 text-small text-muted">
            {t('Deposit')}: {t(a.deposit_months === 1 ? '1 month' : '{n} months', { n: a.deposit_months })} · {t('Minimum contract')}: {t(a.min_contract)} · {t('Rent paid')}: {t(a.pay_every)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-3 border-line md:w-60 md:border-s md:ps-4">
          {broker ? (
            <div className="flex min-w-0 items-center gap-2">
              <Avatar name={broker.name} size={36} />
              <div className="min-w-0">
                <div className="text-tiny text-muted">{t('Property manager')}</div>
                <div className="truncate text-body font-semibold">{broker.name}</div>
                <a href={`tel:${broker.phone}`} className="ltr text-small text-accent">
                  {broker.phone}
                </a>
              </div>
            </div>
          ) : (
            <p className="text-small text-muted">{a.status === 'draft' ? t('Property manager assigned after you publish.') : t('Shaqah is assigning a property manager…')}</p>
          )}
          {phase !== 'rented' && phase !== 'draft' && (
            <div className="grid grid-cols-3 gap-1.5 text-center">
              {[
                [stats.views, 'Views'],
                [stats.visits, 'Visits'],
                [stats.deals, 'Deals'],
              ].map(([n, l]) => (
                <div key={l} className="rounded-button bg-surface-alt px-1 py-1.5">
                  <div className="text-[16px] font-bold">{n}</div>
                  <div className="text-tiny text-muted">{t(String(l))}</div>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {a.status === 'draft' && (
              <ButtonLink to={`/owner/apartments/${a.id}/edit/1`} className="!min-h-[40px] flex-1 !text-body">
                {t('Continue listing')}
              </ButtonLink>
            )}
            {a.status === 'listed' && !draft && (
              <Button variant="secondary" size="sm" icon={Pause} onClick={() => act.mutate(() => post(`/owner/apartments/${a.id}/pause`))}>
                {t('Pause listing')}
              </Button>
            )}
            {a.status === 'paused' && (
              <Button size="sm" icon={Play} onClick={() => act.mutate(() => post(`/owner/apartments/${a.id}/publish`))}>
                {t('List again')}
              </Button>
            )}
            {phase === 'looking' && (
              <ButtonLink to={`/owner/contracts/new?apartment=${a.id}`} variant="soft" className="!min-h-[36px] !px-3 !text-small" icon={FilePlus2}>
                {t('Add a contract')}
              </ButtonLink>
            )}
          </div>
        </div>
        </div>
        {!contract && a.rent ? <OwnerPayout a={a} pct={cfg.data?.owner_commission_pct ?? 0} className="mt-4 border-t border-line pt-4" /> : null}
      </Card>

      {phase === 'draft' && (
        <InfoNote tone="warn" className="mt-5">
          {t('This apartment is a draft. Finish the steps and publish it so we can assign a property manager.')}
        </InfoNote>
      )}
      {(a.status === 'awaiting_broker' || (a.status === 'listed' && !a.broker_id)) && (
        <InfoNote icon={Clock3} className="mt-5">
          {t('Your apartment is live and tenants can see it. We are assigning a property manager to handle the visits, usually within 24 hours.')}
        </InfoNote>
      )}

      {/* Rented: payments timeline, lease details and actions */}
      {contract && (
        <section className="mt-6">
          <h2 className="mb-3 text-h2">{t('Rent and contract')}</h2>
          <ContractPanel c={contract} a={a} payments={q.data.lease!.payments} />
        </section>
      )}

      {/* Contract phase: the contract template on top of the board */}
      {draft && (
        <section className="mt-6">
          <h2 className="mb-1 text-h2">{t('Contract')}</h2>
          <p className="mb-3 text-small text-muted">{t('Your property manager started this contract with {name}. Add your details and invoices, then approve it.', { name: draft.tenant_label })}</p>
          <ContractBuilder key={draft.id} c={draft} a={a} back={`/owner/apartments/${a.id}`} embedded />
        </section>
      )}

      {/* Looking for a tenant (and during the contract phase): the broker's deals, read-only */}
      {(phase === 'looking' || phase === 'contract') && a.broker_id && (
        <section className="mt-8">
          <h2 className="mb-1 text-h2">{t('Interested tenants')}</h2>
          <p className="mb-3 text-small text-muted">{t('Your property manager handles visits and negotiation. You see every step here; tenant names stay private until the contract.')}</p>
          <OpportunityBoard board={board} readOnly />
        </section>
      )}

      {past.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-h2">{t('Past contracts')}</h2>
          <ul className="space-y-2">
            {past.map((c) => (
              <li key={c.id}>
                <Link to={`/owner/contracts/${c.id}`} className="flex items-center gap-3 rounded-card bg-card p-4 hover:bg-surface-alt">
                  <FileSignature className="h-5 w-5 text-muted" aria-hidden />
                  <span className="flex-1 text-body">{c.tenant_name}</span>
                  <span className="text-small text-muted">
                    {dateLabel(lang, c.start)} – {dateLabel(lang, c.end)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Review before publishing (Shattab's PublishPage). */
export function PublishPage() {
  const { id } = useParams();
  const { t, lang } = useT();
  const nav = useNavigate();
  const act = useAct();
  const q = useOwnerApartment(id);
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to="/owner" replace />;
  const a = q.data.apartment;
  if (a.status !== 'draft')
    return (
      <div className="mx-auto max-w-form py-10 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success-bg">
          <CheckCircle2 className="h-8 w-8 text-success" aria-hidden />
        </div>
        <h1 className="mt-4 text-h1">{t('Your apartment is published')}</h1>
        <p className="mx-auto mt-2 max-w-md text-body text-muted">{t('Tenants can find it and request visits now. We are assigning a property manager to handle the visits, and you will see every request here.')}</p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <ButtonLink to={`/owner/apartments/${a.id}`}>{t('Open the apartment')}</ButtonLink>
          <ButtonLink to="/owner/apartments/new" variant="secondary">
            {t('List another apartment')}
          </ButtonLink>
        </div>
      </div>
    );
  return (
    <div className="mx-auto max-w-form">
      <PageHeader back={`/owner/apartments/${a.id}/edit/4`} title={t('Review and publish')} sub={t('This is what tenants will see.')} />
      <Card className="overflow-hidden !p-0">
        {a.photos[0] && <img src={a.photos[0]} alt="" className="aspect-[16/9] w-full object-cover" />}
        <div className="p-5">
          <h2 className="text-h2">{aptTitle(t, a)}</h2>
          <p className="text-small text-muted">{t(a.area_name)}</p>
          <Facts a={a} className="mt-3" />
          <div className="mt-4 divide-y divide-line">
            <KeyValue k={t('Monthly rent')} v={a.rent ? money(lang, a.rent) : '—'} bold />
            <KeyValue k={t('Deposit')} v={t(a.deposit_months === 1 ? '1 month' : '{n} months', { n: a.deposit_months })} />
            <KeyValue k={t('Minimum contract')} v={t(a.min_contract)} />
            <KeyValue k={t('Available from')} v={dateLabel(lang, a.available_from)} />
            <KeyValue k={t('Photos')} v={a.photos.length} />
          </div>
        </div>
      </Card>
      <InfoNote className="mt-4" icon={Eye}>
        {t('Tenants see the area, never the exact address. Your property manager gets the address to run the visits.')}
      </InfoNote>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
        <Button className="sm:flex-1" icon={Send} loading={act.isPending} onClick={() => act.mutate(() => post(`/owner/apartments/${a.id}/publish`))}>
          {t('Publish apartment')}
        </Button>
        <Button variant="secondary" className="sm:flex-1" onClick={() => nav(`/owner/apartments/${a.id}/edit/1`)}>
          {t('Edit details')}
        </Button>
      </div>
    </div>
  );
}
