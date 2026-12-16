// After the contract is filled in: the move-in report (each room's condition and photos, printed as annex 2)
// and the signed copy of the lease. The property manager is responsible for both; the signed copy is needed
// to close the deal.
import { useState } from 'react';
import { BadgeCheck, Camera, Loader2, ClipboardCheck, FileSignature, FileText, Image as ImageIcon, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { dateLabel } from '@/lib/format';
import { Button, Card, ChipGroup, InfoNote, Input, Textarea, useToast } from '@/components/ui';
import { put, upload } from '@/api/client';
import { UploadingNotice } from '@/components/UploadingNotice';
import { useErrorToast } from '@/api/hooks';
import type { CheckinArea, Contract } from '@/api/types';

export const CHECKIN_CONDITIONS = ['New', 'Good', 'Needs repair'];
const AREA_SUGGESTIONS = ['Entrance', 'Living room', 'Bedroom', 'Kitchen', 'Bathroom', 'Balcony'];
const isImage = (url: string) => /\.(jpe?g|png|webp|heic)$/i.test(url);

/** The signed lease: upload a scan or PDF (any number of pages), see it, replace or remove it. */
export function SignedContractCard({ c, canEdit, onSaved, ready, before }: { c: Contract; canEdit: boolean; onSaved: (c: Contract) => void; ready: boolean; before?: () => Promise<void> }) {
  const { t, lang } = useT();
  const toast = useToast();
  const onError = useErrorToast();
  const [busy, setBusy] = useState(false);
  const files = c.signed_files ?? [];
  const save = async (next: { name: string; url: string }[]) => {
    const saved = await put<Contract>(`/contracts/${c.id}/signed`, {
      files: next,
    });
    onSaved(saved);
  };
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      await before?.(); // save any typed details first: the server checks the contract is complete
      const up = await Promise.all(
        Array.from(list).map(async (f) => ({
          name: f.name,
          url: (await upload(f)).url,
        })),
      );
      await save([...files, ...up].slice(0, 10));
      toast(t('Signed contract uploaded'));
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (i: number) => {
    try {
      await save(files.filter((_, k) => k !== i));
    } catch (e) {
      onError(e);
    }
  };
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <FileSignature className="h-5 w-5 text-accent" aria-hidden />
        <h2 className="flex-1 text-h2">{t('Signed contract')}</h2>
        {files.length > 0 ? (
          <span className="inline-flex items-center gap-1 text-small font-semibold text-success">
            <BadgeCheck className="h-4 w-4" aria-hidden />
            {t('Uploaded {d}', {
              d: c.signed_at ? dateLabel(lang, c.signed_at) : '',
            })}
          </span>
        ) : (
          <span className="text-small font-semibold text-warning">{t('Not uploaded yet')}</span>
        )}
      </div>
      <p className="mt-1 text-small text-muted">
        {t('Print or download the contract, have the owner and the tenant sign every page, then upload the signed copy here. It is needed to close the deal.')}
      </p>
      {files.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li key={i} className="inline-flex items-center gap-1 rounded-full border border-border bg-card ps-3 text-small">
              <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 py-1 text-accent hover:underline">
                {isImage(f.url) ? <ImageIcon className="h-4 w-4" aria-hidden /> : <FileText className="h-4 w-4 text-danger" aria-hidden />}
                <span className="ltr max-w-[200px] truncate">{f.name}</span>
              </a>
              {canEdit && (
                <button type="button" onClick={() => void remove(i)} className="inline-flex h-8 w-8 items-center justify-center rounded-full text-danger hover:bg-danger-bg" aria-label={t('Remove')}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit &&
        (ready ? (
          <label
            className={cx(
              'mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-input border-2 border-dashed bg-tint/30 p-4 text-center hover:bg-tint/60',
              busy && 'pointer-events-none opacity-60',
            )}
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin text-tint-ink" aria-hidden /> : <Upload className="h-5 w-5 text-tint-ink" aria-hidden />}
            <span className="text-body font-semibold text-tint-ink">{busy ? t('Uploading…') : t(files.length ? 'Add more pages' : 'Upload the signed contract (PDF or photos)')}</span>
            <input type="file" multiple accept="application/pdf,image/*" className="sr-only" onChange={(e) => void add(e.target.files)} />
          </label>
        ) : (
          <InfoNote className="mt-3">{t('Fill in every detail of the contract first, then print it for signing.')}</InfoNote>
        ))}
    </Card>
  );
}

/** Move-in report: one row per room/area with its condition, notes and photos. Saved with the Save button. */
export function CheckinReport({ c, canEdit, onSaved }: { c: Contract; canEdit: boolean; onSaved: (c: Contract) => void }) {
  const { t } = useT();
  const toast = useToast();
  const onError = useErrorToast();
  const [areas, setAreas] = useState<CheckinArea[]>(c.checkin ?? []);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const change = (next: CheckinArea[]) => {
    setAreas(next);
    setDirty(true);
  };
  const setArea = (id: string, patch: Partial<CheckinArea>) => change(areas.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const addArea = (name = '') =>
    change([
      ...areas,
      {
        id: crypto.randomUUID(),
        area: name,
        condition: '',
        notes: '',
        photos: [],
      },
    ]);
  const addPhotos = async (id: string, list: FileList | null) => {
    if (!list?.length) return;
    setUploading(id);
    try {
      const urls = await Promise.all(Array.from(list).map(async (f) => (await upload(f)).url));
      const a = areas.find((x) => x.id === id)!;
      setArea(id, { photos: [...a.photos, ...urls].slice(0, 12) });
    } catch (e) {
      onError(e);
    } finally {
      setUploading(null);
    }
  };
  const save = async () => {
    setSaving(true);
    try {
      onSaved(await put<Contract>(`/contracts/${c.id}/checkin`, areas));
      setDirty(false);
      toast(t('Move-in report saved'));
    } catch (e) {
      onError(e);
    } finally {
      setSaving(false);
    }
  };
  const missing = areas.filter((a) => !a.area.trim() || !a.condition).length;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <ClipboardCheck className="h-5 w-5 text-accent" aria-hidden />
        <h2 className="flex-1 text-h2">{t('Move-in report')}</h2>
        {canEdit &&
          (uploading ? (
            <UploadingNotice className="!min-h-[36px] flex-none !text-small" />
          ) : (
            <Button size="sm" icon={Save} loading={saving} disabled={!dirty || missing > 0} onClick={() => void save()}>
              {t('Save')}
            </Button>
          ))}
      </div>
      <p className="mt-1 text-small text-muted">
        {t('The state of each room on move-in day, with photos. It is printed with the contract as annex 2 and signed by both sides, so the deposit can be settled fairly at move-out.')}
      </p>
      {areas.length === 0 && !canEdit && <p className="mt-3 text-body text-muted">{t('No move-in report yet.')}</p>}
      <ul className="mt-3 space-y-3">
        {areas.map((a) => (
          <li key={a.id} className="rounded-input border border-line p-3">
            <div className="flex gap-2">
              <Input
                className="flex-1"
                aria-label={t('Room or area')}
                placeholder={t('e.g. Master bedroom')}
                disabled={!canEdit}
                value={t(a.area)}
                onChange={(e) => setArea(a.id, { area: e.target.value })}
              />
              {canEdit && (
                <button
                  type="button"
                  onClick={() => change(areas.filter((x) => x.id !== a.id))}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-danger hover:bg-danger-bg"
                  aria-label={t('Remove')}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            <div className="mt-2">
              <ChipGroup options={CHECKIN_CONDITIONS} value={a.condition ? [a.condition] : []} onChange={(v) => canEdit && setArea(a.id, { condition: v[0] ?? '' })} label={t('Condition')} />
            </div>
            <Textarea
              className="mt-2"
              rows={2}
              disabled={!canEdit}
              value={a.notes}
              onChange={(e) => setArea(a.id, { notes: e.target.value })}
              placeholder={t('Notes: scratches, stains, anything not working')}
              aria-label={t('Notes')}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {a.photos.map((p, i) => (
                <div key={p} className="relative">
                  <a href={p} target="_blank" rel="noreferrer">
                    <img src={p} alt="" className="h-16 w-16 rounded-tile object-cover" />
                  </a>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setArea(a.id, {
                          photos: a.photos.filter((_, k) => k !== i),
                        })
                      }
                      className="absolute -end-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-danger shadow"
                      aria-label={t('Remove photo')}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden />
                    </button>
                  )}
                </div>
              ))}
              {canEdit && (
                <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-tile border-2 border-dashed text-tint-ink hover:bg-tint/50">
                  {uploading === a.id ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
                  <span className="text-tiny">{uploading === a.id ? t('Uploading…') : t('Photos')}</span>
                  <input type="file" multiple accept="image/*" className="sr-only" onChange={(e) => void addPhotos(a.id, e.target.files)} />
                </label>
              )}
            </div>
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="mt-3 flex flex-wrap gap-2">
          {AREA_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => addArea(s)}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-card px-3 text-small font-semibold text-accent hover:bg-surface-alt"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t(s)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => addArea()}
            className="inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-border px-3 text-small font-semibold text-muted hover:bg-surface-alt"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {t('Other')}
          </button>
        </div>
      )}
      {canEdit && missing > 0 && <p className="mt-2 text-small text-warning">{t('Give every area a name and a condition to save.')}</p>}
    </Card>
  );
}
