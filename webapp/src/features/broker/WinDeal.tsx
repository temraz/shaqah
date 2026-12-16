// Closing a deal: the property manager marks it Won only after uploading proof that the platform commission was paid,
// one proof from the tenant and one from the owner (the owner's only when the owner rate is above 0).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, FileSignature, FileText, Home, Image as ImageIcon, KeyRound, Trash2, Trophy, Upload } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { money } from '@/lib/format';
import { Button, ChipGroup, Field, InfoNote, LoadingView, Modal, Textarea, useToast } from '@/components/ui';
import { post, upload } from '@/api/client';
import { useAct } from '@/api/hooks';
import { UploadingNotice } from '@/components/UploadingNotice';
import type { CommissionPart, CommissionProof, Opportunity } from '@/api/types';
import { useDeal } from './Board';

const METHODS = ['Bank transfer', 'InstaPay', 'Cash', 'Cheque'];

interface Part {
  method: string;
  files: { file: File; preview: string }[];
}

const emptyPart = (): Part => ({ method: 'Bank transfer', files: [] });

/** One side's proof: how it was paid and the receipt files. */
function ProofSection({
  icon: Icon,
  title,
  sub,
  amount,
  part,
  onChange,
  error,
}: {
  icon: LucideIcon;
  title: string;
  sub: string;
  amount: number;
  part: Part;
  onChange: (p: Part) => void;
  error?: string;
}) {
  const { t, lang } = useT();
  const add = (list: FileList | null) => {
    if (!list) return;
    const out = Array.from(list).map((f) => ({ file: f, preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : '' }));
    onChange({ ...part, files: [...part.files, ...out].slice(0, 5) });
  };
  return (
    <section className={cx('rounded-input border p-4', error ? 'border-danger' : 'border-line')}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-body font-semibold">{title}</div>
          <div className="text-tiny text-muted">{sub}</div>
        </div>
        <span className="text-body font-bold text-accent-deep">{money(lang, amount)}</span>
      </div>
      <div className="mt-3">
        <ChipGroup options={METHODS} value={[part.method]} onChange={(v) => onChange({ ...part, method: v[0] ?? part.method })} label={t('How was it paid?')} />
      </div>
      <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-input border-2 border-dashed bg-tint/30 p-3 text-center hover:bg-tint/60">
        <Upload className="h-5 w-5 text-tint-ink" aria-hidden />
        <span className="text-small font-semibold text-tint-ink">{t(part.method === 'Cash' ? 'Attach a photo of the signed receipt' : 'Attach the transfer screenshot or PDF')}</span>
        <input type="file" multiple accept="image/*,application/pdf" className="sr-only" onChange={(e) => add(e.target.files)} />
      </label>
      {part.files.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {part.files.map((f, i) => (
            <li key={i} className="flex items-center gap-2 rounded-input bg-surface-alt p-2">
              {f.preview ? <img src={f.preview} alt="" className="h-9 w-9 rounded object-cover" /> : <FileText className="h-6 w-6 text-danger" aria-hidden />}
              <span className="ltr min-w-0 flex-1 truncate text-small">{f.file.name}</span>
              <button
                type="button"
                onClick={() => onChange({ ...part, files: part.files.filter((_, k) => k !== i) })}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-danger hover:bg-danger-bg"
                aria-label={t('Remove')}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1.5 text-small text-danger">{error}</p>}
    </section>
  );
}

export function WinDealModal({ o, onClose }: { o: Opportunity | null; onClose: () => void }) {
  const { t, lang, ar } = useT();
  const toast = useToast();
  const act = useAct();
  const nav = useNavigate();
  const q = useDeal(o?.id);
  const [tenant, setTenant] = useState<Part>(emptyPart);
  const [owner, setOwner] = useState<Part>(emptyPart);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ tenant?: string; owner?: string }>({});
  if (!o) return null;
  const c = q.data?.commission;
  const contract = q.data?.contract;
  const ownerPays = (c?.owner ?? 0) > 0;
  const send = async (p: Part) => {
    const up = await Promise.all(p.files.map((f) => upload(f.file)));
    return { method: p.method, files: up.map((u, i) => ({ name: p.files[i].file.name, url: u.url })) };
  };
  const submit = () => {
    const errs = {
      tenant: tenant.files.length ? undefined : t('Attach the tenant’s proof of payment'),
      owner: ownerPays && !owner.files.length ? t('Attach the owner’s proof of payment') : undefined,
    };
    setErrors(errs);
    if (errs.tenant || errs.owner) return;
    act.mutate(
      async () => {
        await post(`/opportunities/${o.id}/win`, { tenant: await send(tenant), owner: ownerPays ? await send(owner) : undefined, note: note.trim() });
      },
      {
        onSuccess: () => {
          toast(t('Deal closed. Shaqah received your commission proof.'));
          onClose();
        },
      },
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={t('Close the deal with {name}', { name: o.tenant_name })}
      footer={
        act.isPending ? (
          <UploadingNotice />
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button icon={Trophy} loading={act.isPending} onClick={submit} disabled={!contract?.ready}>
              {t('Upload and mark as won')}
            </Button>
          </>
        )
      }
    >
      {!c ? (
        <LoadingView />
      ) : (
        <div className="space-y-4">
          <p className="text-body text-muted">{t('A deal is closed once the contract is filled in and signed, and the platform commission is paid.')}</p>
          {contract && !contract.ready && (
            <InfoNote tone="warn" icon={FileSignature}>
              <span className="block font-semibold">{t(!contract.id ? 'Create the contract first' : !contract.filled ? 'Finish the contract first' : 'Upload the signed contract first')}</span>
              {contract.missing.length > 0 && <span className="block text-small">{t('Still missing: {list}', { list: contract.missing.map((m) => t(m)).join(ar ? '، ' : ', ') })}</span>}
              <Button
                size="sm"
                className="mt-2"
                icon={FileSignature}
                loading={act.isPending}
                onClick={() =>
                  contract.id ? nav(`/broker/contracts/${contract.id}`) : act.mutate(async () => nav(`/broker/contracts/${(await post<{ id: string }>(`/opportunities/${o.id}/contract`)).id}`))
                }
              >
                {t(!contract.id ? 'Create contract' : !contract.filled ? 'Continue contract draft' : 'Open the contract')}
              </Button>
            </InfoNote>
          )}
          <div className={cx('grid gap-3', ownerPays && 'md:grid-cols-2')}>
            <ProofSection
              icon={KeyRound}
              title={t('Tenant’s commission')}
              sub={t('{p}% of a year’s rent', { p: c.tenant_pct })}
              amount={c.tenant}
              part={tenant}
              onChange={(p) => {
                setTenant(p);
                setErrors((e) => ({ ...e, tenant: undefined }));
              }}
              error={errors.tenant}
            />
            {ownerPays && (
              <ProofSection
                icon={Home}
                title={t('Owner’s commission')}
                sub={t('{p}% of a year’s rent', { p: c.owner_pct })}
                amount={c.owner}
                part={owner}
                onChange={(p) => {
                  setOwner(p);
                  setErrors((e) => ({ ...e, owner: undefined }));
                }}
                error={errors.owner}
              />
            )}
          </div>
          <div className="flex items-center justify-between rounded-input bg-surface-alt px-4 py-3">
            <span className="text-body font-bold">{t('Total commission')}</span>
            <span className="text-[18px] font-bold text-accent-deep">{money(lang, c.total)}</span>
          </div>
          <p className="-mt-2 text-tiny text-muted">{t('Based on a rent of {x} a month.', { x: money(lang, c.rent) })}</p>
          <Field label={t('Note')} optional>
            {(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. transfer reference number')} />}
          </Field>
        </div>
      )}
    </Modal>
  );
}

function PartFiles({ label, p }: { label: string; p: CommissionPart }) {
  const { t, lang } = useT();
  return (
    <div className="mt-2">
      <p className="text-small text-ink">
        {label} · {money(lang, p.amount)} · {t(p.method || 'Bank transfer')}
      </p>
      <div className="mt-1 flex flex-wrap gap-2">
        {p.files.map((f, i) => (
          <a
            key={i}
            href={f.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-small text-accent hover:bg-surface-alt"
          >
            {/\.(jpe?g|png|webp|heic)$/i.test(f.url) ? <ImageIcon className="h-4 w-4" aria-hidden /> : <FileText className="h-4 w-4 text-danger" aria-hidden />}
            <span className="ltr max-w-[160px] truncate">{f.name}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

/** The commission proofs on a won deal. */
export function CommissionProofNote({ p }: { p: CommissionProof }) {
  const { t, lang } = useT();
  return (
    <div className="rounded-input bg-success-bg/60 p-3">
      <p className="flex items-center gap-1.5 text-small font-semibold text-success">
        <BadgeCheck className="h-4 w-4" aria-hidden />
        {t('Commission paid · {x}', { x: money(lang, p.amount) })}
      </p>
      {p.tenant && <PartFiles label={t('Tenant')} p={p.tenant} />}
      {p.owner && <PartFiles label={t('Owner')} p={p.owner} />}
      {p.note && <p className="mt-1.5 text-small italic text-muted">“{p.note}”</p>}
    </div>
  );
}
