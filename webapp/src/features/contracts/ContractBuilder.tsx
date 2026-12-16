// The contract builder. A broker starts it from a deal; the broker and the owner both fill it in;
// the owner attaches invoices for the furniture and appliances, then approves it, which makes it the
// active lease and starts rent tracking.
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, CheckCircle2, FileText, Paperclip, Plus, Scale, Send, Trash2, Loader2 } from 'lucide-react';
import { useT } from '@/i18n';
import { PAY_PLANS, planMonths } from '@/lib/choices';
import { cx } from '@/lib/cx';
import { dateLabel, digitsOnly, money, num } from '@/lib/format';
import { Button, Card, ChipGroup, ConfirmDialog, Field, InfoNote, Input, LoadingView, Pill, Select, Tabs, useToast } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { del, get, post, put, upload } from '@/api/client';
import { useAct, useErrorToast } from '@/api/hooks';
import { useMe } from '@/api/session';
import { aptTitle } from '@/features/shared/apartment';
import type { Apartment, Contract, InventoryItem } from '@/api/types';
import { LeaseDocument } from './LeaseDocument';
import { ContractExport } from './ContractExport';
import { UploadingNotice } from '@/components/UploadingNotice';
import { CheckinReport, SignedContractCard } from './SignedAndCheckin';

const UTILITIES = ['Electricity', 'Water', 'Gas', 'Internet', 'Building maintenance'];
const CONDITIONS = ['New', 'Good', 'Used'];
const DURATIONS = [6, 12, 24, 36];
const numOr0 = (s: string) => Number(digitsOnly(s) || 0);
/** Empty input → null (not filled in yet), so nothing in the template has a default value. */
const numOrNull = (s: string) => (digitsOnly(s) ? Number(digitsOnly(s)) : null);

/** What is still missing before the owner can approve. */
export function draftMissing(c: Contract): string[] {
  return [
    !c.landlord_name?.trim() && "owner's name",
    !/^\d{14}$/.test(c.landlord_id_no ?? '') && "owner's national ID",
    !c.landlord_address?.trim() && "owner's address",
    !c.tenant_name.trim() && "tenant's name",
    !/^\d{14}$/.test(c.tenant_id_no ?? '') && "tenant's national ID",
    !c.tenant_address?.trim() && "tenant's address",
    !c.unit_desc?.trim() && 'apartment address',
    !c.court?.trim() && 'competent court',
    !c.start && 'start date',
    !(c.months > 0) && 'duration',
    !(c.rent > 0) && 'monthly rent',
    c.deposit == null && 'deposit',
    c.pay_day == null && 'rent due day',
    c.increase_pct == null && 'yearly increase',
    c.notice_days == null && 'notice to end early',
    c.late_months == null && 'months of unpaid rent that end the contract',
    (c.inventory ?? []).some((i) => !i.name.trim()) && 'item names on the furniture list',
  ].filter(Boolean) as string[];
}

export function ContractBuilderPage() {
  const { id } = useParams();
  const { t } = useT();
  const me = useMe()!;
  const isOwner = me.role === 'owner';
  const q = useQuery({
    queryKey: ['contract', id],
    queryFn: () => get<{ contract: Contract; apartment: Apartment }>(`/contracts/${id}`),
  });
  if (q.isLoading) return <LoadingView />;
  if (!q.data) return <Navigate to={isOwner ? '/owner' : '/broker'} replace />;
  const { contract: c, apartment: a } = q.data;
  if (isOwner) return <Navigate to={`/owner/apartments/${c.apartment_id}`} replace />;
  const back = isOwner ? `/owner/apartments/${c.apartment_id}` : `/broker/apartments/${c.apartment_id}`;
  return (
    <>
      <PageHeader back={back} title={t(c.status === 'draft' ? 'Contract draft' : 'Contract')} sub={`${aptTitle(t, a)} · ${t(a.area_short)} · ${c.tenant_label}`} />
      <ContractBuilder key={c.id} c={c} a={a} back={back} />
    </>
  );
}

/** The builder itself; `embedded` keeps the owner on the apartment page after approving. */
export function ContractBuilder({ c: initial, a, back, embedded }: { c: Contract; a: Apartment; back: string; embedded?: boolean }) {
  const { t, lang, ar } = useT();
  const me = useMe()!;
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const act = useAct();
  const onError = useErrorToast();
  const [view, setView] = useState<'form' | 'doc'>('form');
  const [approving, setApproving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Edits apply here at once and are saved to the server shortly after typing stops.
  const [c, setC] = useState(initial);
  const [editor, setEditor] = useState(initial.updated_by_name);
  const pending = useRef<Partial<Contract>>({});
  const timer = useRef<number>();
  const flush = async () => {
    window.clearTimeout(timer.current);
    const body = pending.current;
    pending.current = {};
    if (!Object.keys(body).length) return;
    try {
      const saved = await put<{ contract: Contract }>(`/contracts/${c.id}`, body);
      setEditor(saved.contract.updated_by_name);
      void qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== 'contract',
      });
    } catch (e) {
      onError(e);
    }
  };
  useEffect(() => () => void flush(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const isOwner = me.role === 'owner';
  const base = isOwner ? '/owner' : '/broker';
  const editable = c.status === 'draft';
  const set = (patch: Partial<Contract>) => {
    setC((x) => ({ ...x, ...patch }));
    pending.current = { ...pending.current, ...patch };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 700);
  };
  const items = c.inventory ?? [];
  const setItem = (iid: string, patch: Partial<InventoryItem>) =>
    set({
      inventory: items.map((i) => (i.id === iid ? { ...i, ...patch } : i)),
    });
  const total = items.reduce((s, i) => s + i.value * i.qty, 0);
  const verified = items.filter((i) => i.invoice).length;
  const missing = draftMissing(c);
  // Invoices uploading right now (by item): sending or approving waits until they finish.
  const [uploadingIds, setUploadingIds] = useState<string[]>([]);
  const attach = async (iid: string, f: File) => {
    setUploadingIds((x) => [...x, iid]);
    try {
      const u = await upload(f);
      setItem(iid, { invoice: f.name, invoice_url: u.url });
    } catch (e) {
      onError(e);
    } finally {
      setUploadingIds((x) => x.filter((y) => y !== iid));
    }
  };

  const form = (
    <div className="space-y-5">
      <Card className="space-y-4 p-5">
        <h2 className="text-h2">{t('Owner (landlord)')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Full name')} hint={t('As written on the national ID')}>
            {(fid, d) => <Input id={fid} aria-describedby={d} disabled={!editable} value={c.landlord_name ?? ''} onChange={(e) => set({ landlord_name: e.target.value })} />}
          </Field>
          <Field label={t('National ID')} hint={t('14 digits')}>
            {(fid, d) => (
              <Input
                id={fid}
                aria-describedby={d}
                disabled={!editable}
                inputMode="numeric"
                ltr
                value={c.landlord_id_no ?? ''}
                onChange={(e) =>
                  set({
                    landlord_id_no: digitsOnly(e.target.value).slice(0, 14),
                  })
                }
              />
            )}
          </Field>
        </div>
        <Field label={t('Address')}>{(fid) => <Input id={fid} disabled={!editable} value={c.landlord_address ?? ''} onChange={(e) => set({ landlord_address: e.target.value })} />}</Field>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="text-h2">{t('Tenant')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Full name')} hint={t('As written on the national ID')}>
            {(fid, d) => <Input id={fid} aria-describedby={d} disabled={!editable} value={c.tenant_name} onChange={(e) => set({ tenant_name: e.target.value })} />}
          </Field>
          <Field label={t('National ID')} hint={t('14 digits')}>
            {(fid, d) => (
              <Input
                id={fid}
                aria-describedby={d}
                disabled={!editable}
                inputMode="numeric"
                ltr
                value={c.tenant_id_no ?? ''}
                onChange={(e) => set({ tenant_id_no: digitsOnly(e.target.value).slice(0, 14) })}
              />
            )}
          </Field>
          <Field label={t('Mobile')}>
            {(fid) => <Input id={fid} disabled={!editable} inputMode="tel" ltr value={c.tenant_phone} onChange={(e) => set({ tenant_phone: digitsOnly(e.target.value).slice(0, 11) })} />}
          </Field>
          <Field label={t('Address')}>{(fid) => <Input id={fid} disabled={!editable} value={c.tenant_address ?? ''} onChange={(e) => set({ tenant_address: e.target.value })} />}</Field>
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="text-h2">{t('Apartment and terms')}</h2>
        <Field label={t('Apartment address as written in the contract')} hint={t('Apartment no., floor, building, street, area')}>
          {(fid, d) => <Input id={fid} aria-describedby={d} disabled={!editable} value={c.unit_desc ?? ''} onChange={(e) => set({ unit_desc: e.target.value })} />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Start date')}>{(fid) => <Input id={fid} type="date" ltr disabled={!editable} value={c.start} onChange={(e) => set({ start: e.target.value })} />}</Field>
          <Field label={t('Rent due on day')}>
            {(fid) => (
              <Select
                id={fid}
                disabled={!editable}
                value={c.pay_day ?? ''}
                onChange={(e) =>
                  set({
                    pay_day: e.target.value ? Number(e.target.value) : null,
                  })
                }
              >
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
            value={c.months ? [String(c.months)] : []}
            onChange={(v) => editable && set({ months: v[0] ? Number(v[0]) : 0 })}
            labelFor={(o) => t('{n} months', { n: o })}
            label={t('Duration')}
          />
        </div>
        <div>
          <p className="mb-2 text-small font-semibold text-label">{t('Payment plan')}</p>
          <ChipGroup options={PAY_PLANS} value={[c.pay_every || 'Monthly']} onChange={(v) => editable && v[0] && set({ pay_every: v[0] })} label={t('Payment plan')} />
          {c.rent > 0 && c.months > 0 && (
            <p className="mt-1.5 text-small text-muted">
              {t('{n} payments of {x}', {
                n: Math.ceil(c.months / planMonths(c.pay_every)),
                x: money(lang, c.rent * planMonths(c.pay_every)),
              })}
            </p>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('Monthly rent')}>
            {(fid) => <Input id={fid} disabled={!editable} inputMode="numeric" ltr prefix="EGP" value={c.rent ? num(c.rent) : ''} onChange={(e) => set({ rent: numOr0(e.target.value) })} />}
          </Field>
          <Field label={t('Deposit')}>
            {(fid) => (
              <Input id={fid} disabled={!editable} inputMode="numeric" ltr prefix="EGP" value={c.deposit != null ? num(c.deposit) : ''} onChange={(e) => set({ deposit: numOrNull(e.target.value) })} />
            )}
          </Field>
          <Field label={t('Yearly increase')}>
            {(fid) => <Input id={fid} disabled={!editable} inputMode="numeric" ltr suffix="%" value={c.increase_pct ?? ''} onChange={(e) => set({ increase_pct: numOrNull(e.target.value) })} />}
          </Field>
        </div>
        <div>
          <p className="mb-2 text-small font-semibold text-label">{t('Tenant pays')}</p>
          <ChipGroup multi options={UTILITIES} value={c.utilities ?? []} onChange={(v) => editable && set({ utilities: v })} label={t('Tenant pays')} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Notice to end early (days)')}>
            {(fid) => <Input id={fid} disabled={!editable} inputMode="numeric" ltr value={c.notice_days ?? ''} onChange={(e) => set({ notice_days: numOrNull(e.target.value) })} />}
          </Field>
          <Field label={t('Months of unpaid rent that end the contract')}>
            {(fid) => (
              <Select
                id={fid}
                disabled={!editable}
                value={c.late_months ?? ''}
                onChange={(e) =>
                  set({
                    late_months: e.target.value ? Number(e.target.value) : null,
                  })
                }
              >
                <option value="">{t('Choose')}</option>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label={t('Competent court')} hint={t('The court that handles any dispute, e.g. the district court where the apartment is')}>
          {(fid, d) => (
            <Input id={fid} aria-describedby={d} disabled={!editable} value={c.court ?? ''} onChange={(e) => set({ court: e.target.value })} placeholder={t('e.g. New Cairo District Court')} />
          )}
        </Field>
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-h2">{t('Furniture and appliances')}</h2>
          {items.length > 0 && (
            <Pill tone={verified === items.length ? 'success' : 'warn'} icon={BadgeCheck}>
              {t('{v} of {n} verified by invoice', {
                v: verified,
                n: items.length,
              })}
            </Pill>
          )}
        </div>
        <p className="mt-1 text-small text-muted">
          {t('Everything that comes with the apartment and what it is worth. It becomes annex 1 of the contract. The owner attaches invoices to verify the values.')}
        </p>
        {items.length > 0 && (
          <ul className="mt-4 space-y-3">
            {items.map((i) => (
              <li key={i.id} className="rounded-input border border-line p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_80px_130px_150px]">
                  <Input aria-label={t('Item')} placeholder={t('e.g. Refrigerator')} disabled={!editable} value={ar ? t(i.name) : i.name} onChange={(e) => setItem(i.id, { name: e.target.value })} />
                  <Input
                    aria-label={t('Quantity')}
                    inputMode="numeric"
                    ltr
                    disabled={!editable}
                    value={i.qty}
                    onChange={(e) =>
                      setItem(i.id, {
                        qty: Math.max(1, numOr0(e.target.value)),
                      })
                    }
                  />
                  <Select aria-label={t('Condition')} disabled={!editable} value={i.condition} onChange={(e) => setItem(i.id, { condition: e.target.value })}>
                    {CONDITIONS.map((x) => (
                      <option key={x} value={x}>
                        {t(x)}
                      </option>
                    ))}
                  </Select>
                  <Input
                    aria-label={t('Value each')}
                    inputMode="numeric"
                    ltr
                    prefix="EGP"
                    disabled={!editable}
                    value={i.value ? num(i.value) : ''}
                    onChange={(e) => setItem(i.id, { value: numOr0(e.target.value) })}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {i.invoice ? (
                    <a href={i.invoice_url || undefined} target="_blank" rel="noreferrer">
                      <Pill tone="success" icon={BadgeCheck}>
                        {t('Verified')} · <span className="ltr">{i.invoice}</span>
                      </Pill>
                    </a>
                  ) : (
                    <Pill tone="warn">{t('No invoice yet')}</Pill>
                  )}
                  {isOwner && editable && (
                    <label
                      className={cx(
                        'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-small font-semibold text-accent hover:bg-surface-alt',
                        uploadingIds.includes(i.id) && 'pointer-events-none opacity-70',
                      )}
                    >
                      {uploadingIds.includes(i.id) ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Paperclip className="h-3.5 w-3.5" aria-hidden />}
                      {uploadingIds.includes(i.id) ? t('Uploading…') : t(i.invoice ? 'Replace invoice' : 'Attach invoice')}
                      <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && void attach(i.id, e.target.files[0])} />
                    </label>
                  )}
                  {!isOwner && !i.invoice && <span className="text-small text-muted">{t('The owner attaches the invoice')}</span>}
                  {editable && (
                    <button
                      type="button"
                      onClick={() => set({ inventory: items.filter((x) => x.id !== i.id) })}
                      className="ms-auto inline-flex h-8 w-8 items-center justify-center rounded-full text-danger hover:bg-danger-bg"
                      aria-label={t('Remove item')}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {editable && (
            <Button
              variant="secondary"
              size="md"
              icon={Plus}
              onClick={() =>
                set({
                  inventory: [
                    ...items,
                    {
                      id: crypto.randomUUID(),
                      name: '',
                      qty: 1,
                      condition: 'Good',
                      value: 0,
                      invoice: '',
                      invoice_url: '',
                    },
                  ],
                })
              }
            >
              {t('Add item')}
            </Button>
          )}
          {items.length > 0 && <span className="ms-auto text-body font-semibold">{t('Total value {x}', { x: money(lang, total) })}</span>}
        </div>
      </Card>
    </div>
  );

  return (
    <>
      <Card className="mb-5 flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {c.status === 'draft' ? <Pill tone="warn">{t(c.sent_to_owner ? 'Waiting for owner approval' : 'Draft')}</Pill> : <Pill tone="success">{t('Signed and active')}</Pill>}
            {editor && <span className="text-small text-muted">{t('Last edited by {name}', { name: editor })}</span>}
          </div>
          {editable && missing.length > 0 && (
            <p className="mt-1.5 text-small text-muted">
              {t('Still missing: {list}', {
                list: missing.map((m) => t(m)).join(ar ? '، ' : ', '),
              })}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <ContractExport c={c} a={a} before={flush} />
        </div>
        {uploadingIds.length > 0 ? (
          <UploadingNotice count={uploadingIds.length} className="md:max-w-xs" />
        ) : (
          <>
            {editable && !isOwner && (
              <div className="flex gap-2">
                <Button variant="danger" size="md" icon={Trash2} onClick={() => setDeleting(true)}>
                  {t('Delete draft')}
                </Button>
                <Button
                  size="md"
                  icon={Send}
                  disabled={c.sent_to_owner}
                  loading={act.isPending}
                  onClick={() =>
                    act.mutate(
                      async () => {
                        await flush();
                        await post(`/contracts/${c.id}/send`);
                      },
                      {
                        onSuccess: () => {
                          setC((x) => ({ ...x, sent_to_owner: true }));
                          toast(t('Sent to the owner to review and approve'));
                        },
                      },
                    )
                  }
                >
                  {t(c.sent_to_owner ? 'Sent to owner' : 'Send to owner')}
                </Button>
              </div>
            )}
            {editable && isOwner && (
              <Button icon={CheckCircle2} disabled={missing.length > 0} onClick={() => setApproving(true)}>
                {t('Approve and activate')}
              </Button>
            )}
          </>
        )}
      </Card>

      <InfoNote icon={Scale} className="mb-5">
        {t('Template based on the Egyptian Civil Code rules for leases, which apply to every lease since Law 4 of 1996. Have a lawyer review it before you sign.')}
      </InfoNote>

      <div className="mb-4 lg:hidden">
        <Tabs
          label={t('View')}
          value={view}
          onChange={setView}
          tabs={[
            { value: 'form', label: 'Details' },
            { value: 'doc', label: 'Contract' },
          ]}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={cx(view === 'doc' && 'hidden lg:block')}>{form}</div>
        <div className={cx(view === 'form' && 'hidden lg:block')}>
          <Card className="p-6 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
            <div className="mb-3 flex items-center gap-2 text-small font-semibold text-muted">
              <FileText className="h-4 w-4" aria-hidden />
              {t('Contract preview')}
            </div>
            <LeaseDocument c={c} a={a} />
          </Card>
        </div>
      </div>

      {(missing.length === 0 || !editable) && c.status !== 'ended' && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <CheckinReport key={`checkin-${c.id}`} c={c} canEdit onSaved={(x) => setC((y) => ({ ...y, checkin: x.checkin }))} />
          <SignedContractCard
            c={c}
            canEdit
            ready
            before={flush}
            onSaved={(x) =>
              setC((y) => ({
                ...y,
                signed_files: x.signed_files,
                signed_at: x.signed_at,
              }))
            }
          />
        </div>
      )}

      <ConfirmDialog
        open={approving}
        onClose={() => setApproving(false)}
        title="Approve and activate this contract?"
        body={
          <>
            {t('It becomes the active lease from {d}. Shaqah creates {n} rent payments of {x} and starts reminders.', {
              d: dateLabel(lang, c.start),
              n: Math.ceil(c.months / planMonths(c.pay_every)),
              x: money(lang, c.rent * planMonths(c.pay_every)),
            })}
            {items.length > verified && (
              <p className="mt-2 text-warning">
                {t('{n} items have no invoice yet.', {
                  n: items.length - verified,
                })}
              </p>
            )}
          </>
        }
        confirmLabel="Approve and activate"
        onConfirm={() =>
          act.mutateAsync(async () => {
            await flush();
            await post(`/contracts/${c.id}/approve`);
            toast(t('Contract activated. Rent tracking started.'));
            if (!embedded) nav(`${base}/contracts/${c.id}`, { replace: true });
          })
        }
      />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this draft?"
        danger
        confirmLabel="Delete draft"
        onConfirm={() =>
          act.mutateAsync(async () => {
            pending.current = {};
            window.clearTimeout(timer.current);
            await del(`/contracts/${c.id}`);
            nav(back, { replace: true });
          })
        }
      />
    </>
  );
}
