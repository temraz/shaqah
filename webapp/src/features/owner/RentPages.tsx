// Rent and contracts: a lease's payments timeline and actions, the contract page, and adding a lease by hand.
import { useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, FileSignature, FileText, Image as ImageIcon, Paperclip, RefreshCcw, Trash2, Undo2, Upload, Wallet, XCircle } from 'lucide-react';
import { useT } from '@/i18n';
import { PAY_PLANS, planMonths } from '@/lib/choices';
import { cx } from '@/lib/cx';
import { addMonths, dateLabel, daysUntil, digitsOnly, isoDate, money, monthLabel, num } from '@/lib/format';
import { Button, Card, ChipGroup, ConfirmDialog, EmptyState, Field, InfoNote, Input, KeyValue, LoadingView, Modal, Pill, Select, Textarea, useToast, type Tone } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { get, post, upload } from '@/api/client';
import { useAct } from '@/api/hooks';
import { UploadingNotice } from '@/components/UploadingNotice';
export { useAct };
import { aptTitle } from '@/features/shared/apartment';
import { LeaseDocument } from '@/features/contracts/LeaseDocument';
import { ContractExport } from '@/features/contracts/ContractExport';
import { CheckinReport, SignedContractCard } from '@/features/contracts/SignedAndCheckin';
import type { Apartment, Contract, PaymentStatus, ProofFile, RentPayment } from '@/api/types';

const PAY_TONE: Record<PaymentStatus, [string, Tone]> = {
  paid: ['Paid', 'success'],
  pending: ['Waiting for approval', 'info'],
  due: ['Due soon', 'warn'],
  late: ['Late', 'danger'],
  upcoming: ['Upcoming', 'neutral'],
};
const METHODS = ['Bank transfer', 'InstaPay', 'Cash', 'Cheque'];
const TIMELINE: Record<PaymentStatus, string> = { paid: 'bg-success', pending: 'bg-accent', due: 'bg-gold', late: 'bg-danger', upcoming: 'bg-track' };

/** A payment waiting for approval reads differently for the owner (who approves) and the tenant. */
const statusLabel = (s: PaymentStatus, tenantView?: boolean) => (s === 'pending' ? (tenantView ? 'Waiting for the owner' : 'Waiting for your approval') : PAY_TONE[s][0]);

function PaymentStatusPill({ p, tenantView }: { p: RentPayment; tenantView?: boolean }) {
  const { t } = useT();
  const s = p.status;
  const tone = PAY_TONE[s][1];
  const label = statusLabel(s, tenantView);
  const extra = s === 'late' ? ` · ${t('{n} days', { n: -daysUntil(p.due) })}` : '';
  return <Pill tone={tone}>{t(label) + extra}</Pill>;
}

function MarkPaidModal({ p, onClose }: { p: RentPayment | null; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const act = useAct();
  const [method, setMethod] = useState('Bank transfer');
  return (
    <Modal
      open={!!p}
      onClose={onClose}
      title={t('Mark rent as received')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            icon={CheckCircle2}
            loading={act.isPending}
            onClick={() =>
              act.mutate(() => post(`/payments/${p!.id}/mark-paid`, { method }), {
                onSuccess: () => {
                  toast(t('Payment recorded'));
                  onClose();
                },
              })
            }
          >
            {t('Received')}
          </Button>
        </>
      }
    >
      {p && (
        <>
          <p className="text-body text-muted">{t('{amount} for {month}', { amount: money(lang, p.amount), month: monthLabel(lang, p.due) })}</p>
          <p className="mb-2 mt-4 text-small font-semibold text-label">{t('How was it paid?')}</p>
          <ChipGroup options={METHODS} value={[method]} onChange={(v) => setMethod(v[0])} label={t('How was it paid?')} />
        </>
      )}
    </Modal>
  );
}

export function ContractPage() {
  const { id } = useParams();
  const { t } = useT();
  const q = useQuery({ queryKey: ['contract', id], queryFn: () => get<{ contract: Contract; apartment: Apartment; payments: RentPayment[] }>(`/contracts/${id}`) });
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to="/owner" replace />;
  const { contract: c, apartment: a, payments } = q.data;
  if (c.status === 'draft') return <Navigate to={`/owner/apartments/${c.apartment_id}`} replace />;
  return (
    <>
      <PageHeader back={`/owner/apartments/${c.apartment_id}`} title={c.tenant_label} sub={`${aptTitle(t, a)} · ${t(a.area_name)}`} />
      <ContractPanel c={c} a={a} payments={payments} />
    </>
  );
}

/** A lease's payment timeline, details and actions. Used on the contract page and the apartment page. */
export function ContractPanel({ c, a, payments: pays, tenantView }: { c: Contract; a: Apartment; payments: RentPayment[]; tenantView?: boolean }) {
  const canEdit = !tenantView;
  const { t, lang } = useT();
  const nav = useNavigate();
  const act = useAct();
  const [paying, setPaying] = useState<RentPayment | null>(null);
  const [ending, setEnding] = useState(false);
  const [doc, setDoc] = useState(false);
  const [claiming, setClaiming] = useState<RentPayment | null>(null);
  const [rejecting, setRejecting] = useState<RentPayment | null>(null);
  const toast = useToast();
  const paid = pays.filter((p) => p.paid_at);
  const left = daysUntil(c.end);
  const newRent = Math.round((c.rent * (1 + (c.increase_pct ?? 0) / 100)) / 100) * 100;

  return (
    <>
      {c.status === 'active' && left <= 60 && canEdit && (
        <InfoNote tone="warn" icon={CalendarClock} className="mb-5">
          {t('This lease ends on {d}, in {n} days. Renew it with the yearly increase, or end it and relist the apartment.', { d: dateLabel(lang, c.end), n: left })}
        </InfoNote>
      )}
      <Card className="mb-5 p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className="flex-1 text-title">{t('Payments timeline')}</h2>
          {(['paid', 'pending', 'due', 'late', 'upcoming'] as PaymentStatus[]).map((st) => {
            const n = pays.filter((p) => p.status === st).length;
            return n ? (
              <span key={st} className="inline-flex items-center gap-1.5 text-small text-muted">
                <span className={cx('h-2.5 w-2.5 rounded-full', TIMELINE[st])} />
                {t(statusLabel(st, tenantView))} · {n}
              </span>
            ) : null;
          })}
        </div>
        <ol className="mt-4 flex gap-1" aria-label={t('Payments timeline')}>
          {pays.map((p) => {
            const st = p.status;
            return (
              <li key={p.id} className="min-w-0 flex-1" title={`${monthLabel(lang, p.due)} · ${t(statusLabel(st, tenantView))}`}>
                <span className={cx('block h-3 rounded-sm', TIMELINE[st])} />
                <span className="mt-1 block truncate text-center text-tiny text-muted">{lang === 'ar' ? monthLabel(lang, p.due).split(' ')[0] : monthLabel(lang, p.due).slice(0, 3)}</span>
              </li>
            );
          })}
        </ol>
        <div className="mt-2 flex justify-between text-small text-muted">
          <span>{dateLabel(lang, c.start)}</span>
          <span>
            {t('{p} of {n} paid', { p: paid.length, n: pays.length })} ·{' '}
            {money(
              lang,
              paid.reduce((s, p) => s + p.amount, 0),
            )}
          </span>
          <span>{dateLabel(lang, c.end)}</span>
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <h2 className="flex-1 text-h2">{t('Payment schedule')}</h2>
            <span className="text-small text-muted">{t('{p} of {n} paid', { p: paid.length, n: pays.length })}</span>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {pays.map((p, i) => (
              <li key={p.id} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="ltr w-8 text-small font-semibold text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-body font-semibold">{monthLabel(lang, p.due)}</div>
                    <div className="text-small text-muted">
                      {p.paid_at ? t('Paid {d} by {m}', { d: dateLabel(lang, p.paid_at), m: t(p.method ?? '') }) : t('Due {d}', { d: dateLabel(lang, p.due) })}
                    </div>
                  </div>
                  <span className="text-body font-semibold">{money(lang, p.amount)}</span>
                  <PaymentStatusPill p={p} tenantView={tenantView} />
                  {c.status === 'active' &&
                    canEdit &&
                    !p.claim &&
                    (p.paid_at ? (
                      <button
                        type="button"
                        onClick={() => act.mutate(() => post(`/payments/${p.id}/unmark`))}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-surface-alt"
                        aria-label={t('Undo')}
                        title={t('Undo')}
                      >
                        <Undo2 className="h-4 w-4" aria-hidden />
                      </button>
                    ) : (
                      <Button size="sm" variant={p.status === 'upcoming' ? 'secondary' : 'primary'} onClick={() => setPaying(p)}>
                        {t('Mark received')}
                      </Button>
                    ))}
                  {c.status === 'active' && tenantView && !p.paid_at && !p.claim && (
                    <Button size="sm" variant={p.status === 'upcoming' ? 'secondary' : 'primary'} icon={Upload} onClick={() => setClaiming(p)}>
                      {t("I've paid")}
                    </Button>
                  )}
                </div>
                {p.claim && (
                  <div className="ms-11 mt-2 rounded-input bg-accent-soft/60 p-3">
                    <p className="text-small text-ink">
                      {t(tenantView ? 'You sent proof by {m} on {d}. Waiting for the owner to approve.' : '{name} says this is paid by {m} on {d}.', {
                        name: c.tenant_name,
                        m: t(p.claim.method),
                        d: dateLabel(lang, p.claim.at),
                      })}
                    </p>
                    {p.claim.note && <p className="mt-1 text-small italic text-muted">“{p.claim.note}”</p>}
                    <ProofFiles files={p.claim.files} />
                    {canEdit && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" icon={CheckCircle2} onClick={() => act.mutate(() => post(`/payments/${p.id}/approve`), { onSuccess: () => toast(t('Payment approved and marked as paid')) })}>
                          {t('Approve, mark as paid')}
                        </Button>
                        <Button size="sm" variant="danger" icon={XCircle} onClick={() => setRejecting(p)}>
                          {t('Not received')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                {!p.claim && !p.paid_at && p.rejected && (
                  <p className="ms-11 mt-2 rounded-input bg-danger-bg p-3 text-small text-danger">{t('The owner did not confirm the last proof: {note}', { note: p.rejected.text })}</p>
                )}
                {p.paid_at && p.proof && (
                  <div className="ms-11">
                    <ProofFiles files={p.proof.files} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <aside className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <FileSignature className="h-5 w-5 text-accent" aria-hidden />
              <h2 className="flex-1 text-title">{t('Contract')}</h2>
              {c.status === 'ended' ? <Pill>{t('Ended')}</Pill> : <Pill tone="success">{t('Active')}</Pill>}
            </div>
            <div className="mt-2 divide-y divide-line">
              <KeyValue k={t('Tenant')} v={c.tenant_name} />
              <KeyValue k={t('Mobile')} v={<span className="ltr">{c.tenant_phone}</span>} />
              <KeyValue k={t('Starts')} v={dateLabel(lang, c.start)} />
              <KeyValue k={t('Ends')} v={dateLabel(lang, c.end)} />
              <KeyValue k={t('Monthly rent')} v={money(lang, c.rent)} bold />
              <KeyValue k={t('Deposit')} v={money(lang, c.deposit ?? 0)} />
              <KeyValue k={t('Rent due on')} v={t('Day {n} of each month', { n: c.pay_day })} />
              <KeyValue k={t('Yearly increase')} v={`${c.increase_pct ?? 0}%`} />
              <KeyValue
                k={t('Collected so far')}
                v={money(
                  lang,
                  paid.reduce((s, p) => s + p.amount, 0),
                )}
              />
            </div>
            {(c.opportunity_id || tenantView || c.unit_desc) && (
              <Button variant="secondary" block icon={FileText} className="mt-3" onClick={() => setDoc(true)}>
                {t('Contract document')}
              </Button>
            )}
            {c.file_name && (
              <a href={c.file_url || undefined} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-2 rounded-input bg-surface-alt p-3 hover:bg-tint/40">
                <FileText className="h-5 w-5 text-danger" aria-hidden />
                <span className="ltr min-w-0 flex-1 truncate text-small font-semibold">{c.file_name}</span>
              </a>
            )}
          </Card>
          {(c.signed_files?.length ?? 0) > 0 && <SignedContractCard c={c} canEdit={false} ready onSaved={() => undefined} />}
          {c.status === 'active' && canEdit && (
            <Card className="space-y-2 p-5">
              <Button block icon={RefreshCcw} onClick={() => nav(`/owner/contracts/new?apartment=${a.id}&renew=${c.id}`)}>
                {t('Renew at {x}', { x: money(lang, newRent) })}
              </Button>
              <Button block variant="danger" icon={XCircle} onClick={() => setEnding(true)}>
                {t('End contract')}
              </Button>
            </Card>
          )}
        </aside>
      </div>
      {(c.checkin?.length ?? 0) > 0 && (
        <div className="mt-6">
          <CheckinReport c={c} canEdit={false} onSaved={() => undefined} />
        </div>
      )}
      <MarkPaidModal p={paying} onClose={() => setPaying(null)} />
      <ClaimModal key={claiming?.id} p={claiming} onClose={() => setClaiming(null)} />
      <ConfirmDialog
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title="Payment not received?"
        body={t('The tenant sees your note and can send new proof.')}
        note="What is wrong?"
        noteRequired
        confirmLabel="Send back"
        danger
        onConfirm={(note) => act.mutateAsync(() => post(`/payments/${rejecting!.id}/reject`, { note }))}
      />
      <Modal open={doc} onClose={() => setDoc(false)} wide title={t('Contract document')} footer={<ContractExport c={c} a={a} />}>
        <LeaseDocument c={c} a={a} />
      </Modal>
      <ConfirmDialog
        open={ending}
        onClose={() => setEnding(false)}
        title="End this contract?"
        body={t('The apartment goes back to your property manager to find a new tenant. Unpaid months stay on record.')}
        confirmLabel="End contract"
        danger
        onConfirm={() => act.mutateAsync(() => post(`/contracts/${c.id}/end`))}
      />
    </>
  );
}

const DURATIONS = [6, 12, 24, 36];

export function ContractFormPage() {
  const [params] = useSearchParams();
  const renewId = params.get('renew');
  const dash = useQuery({ queryKey: ['owner-apartments', 'all-for-contract'], queryFn: () => get<{ apartment: Apartment; phase: string }[]>('/owner/apartments?limit=100') });
  const renew = useQuery({ queryKey: ['contract', renewId], queryFn: () => get<{ contract: Contract }>(`/contracts/${renewId}`), enabled: !!renewId });
  if (dash.isLoading || (renewId && renew.isLoading)) return <LoadingView />;
  const renewOf = renew.data?.contract;
  const options = (dash.data ?? []).map((x) => x.apartment).filter((a) => a.status !== 'draft' && (a.status !== 'rented' || a.id === renewOf?.apartment_id));
  return <ContractForm options={options} renewOf={renewOf} initialApt={params.get('apartment') ?? options[0]?.id ?? ''} />;
}

function ContractForm({ options, renewOf, initialApt }: { options: Apartment[]; renewOf?: Contract; initialApt: string }) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const toast = useToast();
  const act = useAct();
  const [aptId, setAptId] = useState(initialApt);
  const [name, setName] = useState(renewOf?.tenant_name ?? '');
  const [phone, setPhone] = useState(renewOf?.tenant_phone ?? '');
  // A new contract starts blank; a renewal continues from the lease it renews.
  const [start, setStart] = useState(renewOf ? addMonths(renewOf.start, renewOf.months) : '');
  const [months, setMonths] = useState(renewOf ? renewOf.months : 0);
  const [rent, setRent] = useState<number | null>(renewOf ? Math.round((renewOf.rent * (1 + (renewOf.increase_pct ?? 0) / 100)) / 100) * 100 : null);
  const [depositMonths, setDepositMonths] = useState<number | null>(renewOf && renewOf.rent && renewOf.deposit != null ? Math.round(renewOf.deposit / renewOf.rent) : null);
  const [payDay, setPayDay] = useState<number | null>(renewOf?.pay_day ?? null);
  // The plan defaults to the one in the apartment's ad (a renewal keeps the old lease's plan).
  const adPlan = (id: string) => {
    const p = options.find((a) => a.id === id)?.pay_every ?? '';
    return PAY_PLANS.includes(p) ? p : 'Monthly';
  };
  const [plan, setPlan] = useState(renewOf?.pay_every || adPlan(initialApt));
  const [increase, setIncrease] = useState<number | null>(renewOf?.increase_pct ?? null);
  const [file, setFile] = useState<File | null>(null);
  const fileName = file?.name ?? null;
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (options.length === 0)
    return (
      <>
        <PageHeader back="/owner" title={t('New contract')} />
        <EmptyState icon={FileSignature} title="No apartment to add a contract to" sub="Publish an apartment first. Rented apartments already have a contract." />
      </>
    );

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!aptId) errs.apt = t('Choose the apartment');
    if (!name.trim()) errs.name = t("Write the tenant's name");
    if (!/^01\d{9}$/.test(phone)) errs.phone = t('Enter an Egyptian mobile number, 11 digits starting with 01');
    if (!rent || rent < 1000) errs.rent = t('Enter the monthly rent');
    if (!start) errs.start = t('Choose the start date');
    if (!months) errs.months = t('Choose the duration');
    if (payDay == null) errs.payDay = t('Choose the day rent is due');
    if (depositMonths == null) errs.deposit = t('Choose the deposit');
    if (increase == null) errs.increase = t('Enter the yearly increase (0 if none)');
    setErrors(errs);
    if (Object.keys(errs).length) return;
    act.mutate(async () => {
      const f = file ? await upload(file) : null;
      const c = await post<Contract>('/owner/contracts', {
        apartment_id: aptId,
        renew_of: renewOf?.id,
        tenant_name: name.trim(),
        tenant_phone: phone,
        start,
        months,
        rent,
        deposit: rent! * depositMonths!,
        pay_day: payDay,
        pay_every: plan,
        increase_pct: increase,
        file_url: f?.url,
        file_name: f?.name,
      });
      toast(t(renewOf ? 'Contract renewed. Rent tracking continues.' : 'Contract saved. Shaqah now tracks every payment.'));
      nav(`/owner/apartments/${c.apartment_id}`, { replace: true });
    });
  };

  return (
    <div className="mx-auto max-w-form">
      <PageHeader back={aptId ? `/owner/apartments/${aptId}` : '/owner'} title={t(renewOf ? 'Renew contract' : 'New contract')} sub={t('Shaqah builds the payment schedule from these details.')} />
      <form onSubmit={save} className="space-y-5">
        <Card className="space-y-5 p-5">
          <Field label={t('Apartment')} error={errors.apt}>
            {(id) => (
              <Select
                id={id}
                value={aptId}
                onChange={(e) => {
                  setAptId(e.target.value);
                  setPlan(adPlan(e.target.value));
                }}
                disabled={!!renewOf}
              >
                {options.map((a) => (
                  <option key={a.id} value={a.id}>
                    {aptTitle(t, a)} · {t(a.area_short)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("Tenant's full name")} error={errors.name}>
            {(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label={t("Tenant's mobile")} error={errors.phone}>
            {(id, d) => <Input id={id} aria-describedby={d} inputMode="tel" ltr placeholder="01xxxxxxxxx" value={phone} onChange={(e) => setPhone(digitsOnly(e.target.value).slice(0, 11))} />}
          </Field>
        </Card>
        <Card className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Start date')} error={errors.start}>
              {(id) => <Input id={id} type="date" ltr value={start} onChange={(e) => setStart(e.target.value)} />}
            </Field>
            <Field label={t('Rent due on day')} error={errors.payDay}>
              {(id) => (
                <Select id={id} value={payDay ?? ''} onChange={(e) => setPayDay(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">{t('Choose')}</option>
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <div>
            <p className="mb-2 text-small font-semibold text-label">{t('Duration')}</p>
            <ChipGroup
              options={DURATIONS.map(String)}
              value={months ? [String(months)] : []}
              onChange={(v) => setMonths(v[0] ? Number(v[0]) : 0)}
              labelFor={(o) => t('{n} months', { n: o })}
              label={t('Duration')}
            />
            {errors.months && <p className="mt-1.5 text-small text-danger">{errors.months}</p>}
            {start && months > 0 && (
              <p className="mt-1.5 text-small text-muted">
                {t('Ends {d}', { d: dateLabel(lang, isoDate(new Date(new Date(start).getFullYear(), new Date(start).getMonth() + months, new Date(start).getDate() - 1))) })}
              </p>
            )}
          </div>
          <div>
            <p className="mb-2 text-small font-semibold text-label">{t('Payment plan')}</p>
            <ChipGroup options={PAY_PLANS} value={[plan]} onChange={(v) => v[0] && setPlan(v[0])} label={t('Payment plan')} />
          </div>
          <Field label={t('Monthly rent')} error={errors.rent}>
            {(id, d) => (
              <Input
                id={id}
                aria-describedby={d}
                inputMode="numeric"
                ltr
                prefix="EGP"
                value={rent ? num(rent) : ''}
                onChange={(e) => setRent(digitsOnly(e.target.value) ? Number(digitsOnly(e.target.value)) : null)}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Deposit (months)')} error={errors.deposit} hint={rent && depositMonths != null ? money(lang, rent * depositMonths) : undefined}>
              {(id) => (
                <Select id={id} value={depositMonths ?? ''} onChange={(e) => setDepositMonths(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">{t('Choose')}</option>
                  {[0, 1, 2, 3, 4, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t('Yearly increase')} error={errors.increase}>
              {(id) => (
                <Input id={id} inputMode="numeric" ltr suffix="%" value={increase ?? ''} onChange={(e) => setIncrease(digitsOnly(e.target.value) ? Number(digitsOnly(e.target.value)) : null)} />
              )}
            </Field>
          </div>
          <div>
            <p className="mb-2 text-small font-semibold text-label">
              {t('Signed contract')} <span className="font-normal text-muted">({t('optional')})</span>
            </p>
            <label className="flex cursor-pointer items-center gap-3 rounded-input border border-dashed bg-tint/30 p-4 hover:bg-tint/60">
              <Paperclip className="h-5 w-5 text-tint-ink" aria-hidden />
              <span className="ltr min-w-0 flex-1 truncate text-body font-medium text-tint-ink">{fileName ?? t('Attach the PDF or a photo')}</span>
              <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        </Card>
        {rent && months > 0 && payDay != null && (
          <InfoNote icon={Wallet}>
            {t('{n} payments of {x}, due on day {d}. Shaqah reminds the tenant 3 days before each one.', {
              n: Math.ceil(months / planMonths(plan)),
              x: money(lang, rent * planMonths(plan)),
              d: payDay,
            })}
          </InfoNote>
        )}
        {act.isPending ? (
          <UploadingNotice />
        ) : (
          <Button type="submit" block icon={FileSignature}>
            {t(renewOf ? 'Renew contract' : 'Save contract')}
          </Button>
        )}
      </form>
    </div>
  );
}

/** Proof files as chips; images open in a preview. */
const isImage = (url: string) => /\.(jpe?g|png|webp|heic|svg)$/i.test(url) || url.startsWith('data:image');

function ProofFiles({ files }: { files: ProofFile[] }) {
  const { t } = useT();
  const [show, setShow] = useState<ProofFile | null>(null);
  if (!files.length) return null;
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        {files.map((f, i) =>
          isImage(f.url) ? (
            <button
              key={i}
              type="button"
              onClick={() => setShow(f)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-small text-accent hover:bg-surface-alt"
            >
              <ImageIcon className="h-4 w-4" aria-hidden />
              <span className="ltr max-w-[180px] truncate">{f.name}</span>
            </button>
          ) : (
            <a
              key={i}
              href={f.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-small text-accent hover:bg-surface-alt"
            >
              <FileText className="h-4 w-4 text-danger" aria-hidden />
              <span className="ltr max-w-[180px] truncate">{f.name}</span>
            </a>
          ),
        )}
      </div>
      <Modal open={!!show} onClose={() => setShow(null)} title={t('Payment proof')}>
        {show && <img src={show.url} alt={show.name} className="mx-auto max-h-[70vh] rounded-input" />}
      </Modal>
    </>
  );
}

/** A small preview of a picked image (the file itself is uploaded when sending). */
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 900 / img.width);
      const cv = document.createElement('canvas');
      cv.width = img.width * scale;
      cv.height = img.height * scale;
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      resolve(cv.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/** The tenant reports a payment with proof; the owner approves it. */
function ClaimModal({ p, onClose }: { p: RentPayment | null; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const [method, setMethod] = useState('Bank transfer');
  const [files, setFiles] = useState<(ProofFile & { file: File })[]>([]);
  const act = useAct();
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const add = async (list: FileList | null) => {
    if (!list) return;
    const out = await Promise.all(Array.from(list).map(async (f) => ({ name: f.name, url: f.type.startsWith('image/') ? await readImage(f) : '', file: f })));
    setFiles((x) => [...x, ...out].slice(0, 5));
    setErr('');
  };
  return (
    <Modal
      open={!!p}
      onClose={onClose}
      title={t('Report a payment')}
      footer={
        act.isPending ? (
          <UploadingNotice />
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button
              icon={Upload}
              loading={act.isPending}
              onClick={() => {
                if (!files.length) return setErr(t('Attach at least one proof: a screenshot, PDF or photo of the receipt'));
                act.mutate(
                  async () => {
                    const uploaded = await Promise.all(files.map((f) => upload(f.file)));
                    await post(`/payments/${p!.id}/claim`, { method, note: note.trim(), files: uploaded.map((u, i) => ({ name: files[i].name, url: u.url })) });
                  },
                  {
                    onSuccess: () => {
                      toast(t('Sent. The owner will confirm the payment.'));
                      onClose();
                    },
                  },
                );
              }}
            >
              {t('Send for approval')}
            </Button>
          </>
        )
      }
    >
      {p && (
        <div className="space-y-4">
          <p className="text-body text-muted">{t('{amount} for {month}', { amount: money(lang, p.amount), month: monthLabel(lang, p.due) })}</p>
          <div>
            <p className="mb-2 text-small font-semibold text-label">{t('How did you pay?')}</p>
            <ChipGroup options={METHODS} value={[method]} onChange={(v) => setMethod(v[0])} label={t('How did you pay?')} />
          </div>
          <div>
            <p className="mb-2 text-small font-semibold text-label">{t('Proof of payment')}</p>
            <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-input border-2 border-dashed bg-tint/30 p-5 text-center hover:bg-tint/60">
              <Upload className="h-6 w-6 text-tint-ink" aria-hidden />
              <span className="text-body font-semibold text-tint-ink">{t('Attach a screenshot, PDF or photo')}</span>
              <span className="text-small text-muted">{t(method === 'Cash' ? 'For cash, a photo of the signed receipt' : 'The transfer confirmation or bank receipt')}</span>
              <input type="file" multiple accept="image/*,application/pdf" className="sr-only" onChange={(e) => void add(e.target.files)} />
            </label>
            {files.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-input bg-surface-alt p-2">
                    {f.url ? <img src={f.url} alt="" className="h-10 w-10 rounded object-cover" /> : <FileText className="h-6 w-6 text-danger" aria-hidden />}
                    <span className="ltr min-w-0 flex-1 truncate text-small">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setFiles(files.filter((_, k) => k !== i))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-danger hover:bg-danger-bg"
                      aria-label={t('Remove')}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {err && <p className="mt-1.5 text-small text-danger">{err}</p>}
          </div>
          <Field label={t('Note to the owner')} optional>
            {(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. transfer reference number')} />}
          </Field>
        </div>
      )}
    </Modal>
  );
}
