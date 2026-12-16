// List or edit an apartment in 4 steps: Shattab's unit flow, tailored for rent.
// 1 the apartment and where it is · 2 rooms and furnishing · 3 rent and terms · 4 photos.
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, ImagePlus, Loader2, MapPin, Trash2 } from 'lucide-react';
import { useT } from '@/i18n';
import { AMENITIES, FURNISHING, KITCHEN, MIN_CONTRACT, PAY_EVERY, SUITS, UNIT_TYPES } from '@/lib/choices';
import { digitsOnly, isoDate, money, num } from '@/lib/format';
import { cx } from '@/lib/cx';
import { findArea } from '@/lib/areas';
import { Button, Card, ChipGroup, Counter, Field, FieldLabel, InfoNote, Input, Stepper, SwitchRow, Textarea, useToast } from '@/components/ui';
import { AreaPicker } from '@/components/AreaPicker';
import { MapPicker } from '@/components/MapPicker';
import { MapView } from '@/components/MapView';
import { PageHeader } from '@/layouts/PageHeader';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post, put, upload } from '@/api/client';
import { useErrorToast } from '@/api/hooks';
import { LoadingView } from '@/components/ui';
import { UploadingNotice } from '@/components/UploadingNotice';
import type { Apartment, ApartmentInput } from '@/api/types';

const EMPTY: ApartmentInput = {
  unit_type: '',
  area_name: '',
  area_short: '',
  address_kind: '',
  address: '',
  lat: null,
  lng: null,
  sqm: null,
  floor: null,
  beds: 0,
  baths: 0,
  receptions: 0,
  balconies: 0,
  furnishing: '',
  kitchen: '',
  amenities: [],
  rent: null,
  deposit_months: 0,
  min_contract: '',
  pay_every: '',
  available_from: '',
  suits: [],
  pets: false,
  description: '',
  photos: [],
};

function toInput(a: Apartment): ApartmentInput {
  const out = { ...EMPTY };
  for (const k of Object.keys(EMPTY) as (keyof ApartmentInput)[]) (out as Record<string, unknown>)[k] = a[k] ?? EMPTY[k];
  return out;
}

/** Missing required answers per step. */
function missing(step: number, v: ApartmentInput): string[] {
  if (step === 1)
    return [
      !v.unit_type && 'apartment type',
      !v.area_name && 'city / area',
      !v.address_kind && 'compound or street',
      !v.address.trim() && (v.address_kind === 'Street' ? 'street name' : 'compound name'),
      (v.lat == null || v.lng == null) && 'location on the map',
      !(v.sqm && v.sqm > 0) && 'area in m²',
    ].filter(Boolean) as string[];
  if (step === 2) return [v.beds < 1 && 'number of bedrooms', v.baths < 1 && 'number of bathrooms', !v.furnishing && 'furnishing'].filter(Boolean) as string[];
  if (step === 3)
    return [
      !(v.rent && v.rent >= 1000) && 'monthly rent',
      v.deposit_months < 1 && 'deposit',
      !v.min_contract && 'minimum contract',
      !v.pay_every && 'rent paid',
      !v.available_from && 'available from',
    ].filter(Boolean) as string[];
  if (step === 4) return [v.photos.length < 3 && 'at least 3 photos'].filter(Boolean) as string[];
  return [];
}

const TITLES = [
  ['Tell us about the apartment', 'Where it is and the basics tenants search by.'],
  ['Rooms and furnishing', 'What tenants get when they move in.'],
  ['Rent and terms', 'Your price and the contract you want.'],
  ['Photos', 'Apartments with good photos get more visit requests.'],
];

export function ListingFormPage() {
  const { id, step: stepParam } = useParams();
  const q = useQuery({
    queryKey: ['owner-apartment', id],
    queryFn: () => get<{ apartment: Apartment }>(`/owner/apartments/${id}`),
    enabled: !!id,
  });
  if (id && q.isLoading) return <LoadingView />;
  if (id && !q.data) return <Navigate to="/owner" replace />;
  const step = id ? Math.min(4, Math.max(1, Number(stepParam) || 1)) : 1;
  return <Wizard key={id ?? 'new'} apt={q.data?.apartment} step={step} />;
}

function Wizard({ apt, step }: { apt?: Apartment; step: number }) {
  const { t, ar } = useT();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const onError = useErrorToast();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(0); // photos still uploading: the form can't move on until they finish
  const [v, setV] = useState<ApartmentInput>(apt ? toInput(apt) : EMPTY);
  const [errors, setErrors] = useState<string[]>([]);
  const set = <K extends keyof ApartmentInput>(k: K, val: ApartmentInput[K]) => setV((x) => ({ ...x, [k]: val }));
  const live = apt && apt.status !== 'draft';

  useEffect(() => {
    window.scrollTo(0, 0);
    setErrors([]);
  }, [step]);

  const go = async (to: number | 'publish' | 'draft') => {
    if (uploading > 0) return;
    if (typeof to === 'number' ? to > step : to === 'publish') {
      const m = missing(step, v);
      if (m.length) {
        setErrors(m);
        toast(
          t('Please add: {list}', {
            list: m.map((x) => t(x)).join(ar ? '، ' : ', '),
          }),
          'error',
        );
        return;
      }
    }
    const body = {
      ...v,
      address: v.address.trim(),
      description: v.description.trim(),
    };
    setSaving(true);
    let aid: string;
    try {
      aid = (apt ? await put<Apartment>(`/owner/apartments/${apt.id}`, body) : await post<Apartment>('/owner/apartments', body)).id;
      void qc.invalidateQueries();
    } catch (e) {
      onError(e);
      return;
    } finally {
      setSaving(false);
    }
    if (to === 'draft') {
      toast(t(live ? 'Changes saved' : 'Draft saved'));
      nav(`/owner/apartments/${aid}`);
    } else if (to === 'publish') nav(live ? `/owner/apartments/${aid}` : `/owner/apartments/${aid}/publish`);
    else nav(`/owner/apartments/${aid}/edit/${to}`);
  };

  const [title, sub] = TITLES[step - 1];
  return (
    <div className="mx-auto max-w-form">
      <PageHeader back={step > 1 && apt ? `/owner/apartments/${apt.id}/edit/${step - 1}` : apt ? `/owner/apartments/${apt.id}` : '/owner'} title={t(title)} sub={t(sub)} />
      <div className="mb-5">
        <Stepper step={step} total={4} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void go(step < 4 ? step + 1 : 'publish');
        }}
        className="space-y-6"
      >
        {step === 1 && <Step1 v={v} set={set} errors={errors} />}
        {step === 2 && <Step2 v={v} set={set} errors={errors} />}
        {step === 3 && <Step3 v={v} set={set} errors={errors} />}
        {step === 4 && <Step4 v={v} set={set} errors={errors} onUploading={setUploading} />}

        <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-line bg-card px-4 py-3 sm:static sm:mx-0 sm:flex-row-reverse sm:rounded-card sm:border-0">
          {uploading > 0 ? (
            <UploadingNotice count={uploading} />
          ) : (
            <>
              <Button type="submit" className="sm:flex-1" loading={saving}>
                {step < 4 ? t('Next') : live ? t('Save changes') : t('Review and publish')}
              </Button>
              <Button
                variant="secondary"
                icon={ar ? ArrowRight : ArrowLeft}
                onClick={() => (step > 1 ? void go(step - 1) : nav(apt ? `/owner/apartments/${apt.id}` : '/owner'))}
                disabled={saving}
                className="sm:flex-1"
              >
                {t('Back')}
              </Button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}

type StepProps = {
  v: ApartmentInput;
  set: <K extends keyof ApartmentInput>(k: K, val: ApartmentInput[K]) => void;
  errors: string[];
};
const errOf = (errors: string[], key: string, t: (s: string, a?: Record<string, string>) => string) => (errors.includes(key) ? t('Please add: {list}', { list: t(key) }) : undefined);
const numOrNull = (s: string) => (digitsOnly(s) ? Number(digitsOnly(s)) : null);

function Step1({ v, set, errors }: StepProps) {
  const { t } = useT();
  const [areaOpen, setAreaOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const area = findArea(v.area_name, v.area_short);
  return (
    <Card className="space-y-6 p-5">
      <Field label={t('Apartment type')} error={errOf(errors, 'apartment type', t)}>
        {() => <ChipGroup label={t('Apartment type')} options={UNIT_TYPES} value={v.unit_type ? [v.unit_type] : []} onChange={(x) => set('unit_type', x[0])} />}
      </Field>

      <Field label={t('City / area')} error={errOf(errors, 'city / area', t)}>
        {(id) => (
          <button
            id={id}
            type="button"
            onClick={() => setAreaOpen(true)}
            className="flex min-h-control w-full items-center gap-2 rounded-input border border-border bg-card px-3.5 text-start text-input font-medium hover:bg-surface-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <MapPin className="h-5 w-5 text-muted" aria-hidden />
            <span className={v.area_name ? 'flex-1 text-ink' : 'flex-1 font-normal text-hint'}>{v.area_name ? t(v.area_name) : t('Select city / area')}</span>
            <ChevronDown className="h-5 w-5 text-muted" aria-hidden />
          </button>
        )}
      </Field>
      <AreaPicker
        open={areaOpen}
        onClose={() => setAreaOpen(false)}
        value={v.area_name}
        onPick={(a) => {
          set('area_name', a.name);
          set('area_short', a.short);
          if (a.name !== v.area_name) {
            set('lat', null);
            set('lng', null);
          }
        }}
      />

      <Field label={t('Compound or street')} error={errOf(errors, 'compound or street', t)}>
        {() => <ChipGroup label={t('Compound or street')} options={['Compound', 'Street']} value={v.address_kind ? [v.address_kind] : []} onChange={(x) => set('address_kind', x[0])} />}
      </Field>
      {v.address_kind && (
        <Field
          label={t(v.address_kind === 'Street' ? 'Street name, building no.' : 'Compound name, building no.')}
          error={errOf(errors, v.address_kind === 'Street' ? 'street name' : 'compound name', t)}
          hint={t('Only your property manager sees the exact address. Tenants see the area.')}
        >
          {(id, d) => <Input id={id} aria-describedby={d} placeholder={t('Name, building no.')} value={v.address} onChange={(e) => set('address', e.target.value)} />}
        </Field>
      )}

      <div>
        <FieldLabel>{t('Location on map')}</FieldLabel>
        {v.lat != null && v.lng != null ? (
          <div className="space-y-2">
            <MapView lat={v.lat} lng={v.lng} pin={{ lat: v.lat, lng: v.lng }} label={t('Location on map')} className="h-44" />
            <Button variant="secondary" size="md" icon={MapPin} onClick={() => setMapOpen(true)} disabled={!area}>
              {t('Change location on map')}
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <Button variant="soft" block icon={MapPin} onClick={() => setMapOpen(true)} disabled={!area}>
              {t('Set location on map')}
            </Button>
            <p className={`text-small ${errors.includes('location on the map') ? 'text-danger' : 'text-muted'}`}>
              {area ? t('Required: drag the map so the pin sits on the building') : t('Choose the area first')}
            </p>
          </div>
        )}
        {area && (
          <MapPicker
            open={mapOpen}
            onClose={() => setMapOpen(false)}
            start={v.lat != null && v.lng != null ? { lat: v.lat, lng: v.lng } : { lat: area.lat, lng: area.lng }}
            areaName={area.name}
            onPick={(lat, lng) => {
              set('lat', lat);
              set('lng', lng);
            }}
          />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Area')} error={errOf(errors, 'area in m²', t)}>
          {(id, d) => (
            <Input id={id} aria-describedby={d} inputMode="numeric" suffix="m²" placeholder={t('e.g. 140')} ltr value={v.sqm ?? ''} onChange={(e) => set('sqm', numOrNull(e.target.value))} />
          )}
        </Field>
        <Field label={t('Floor')} optional>
          {(id) => <Input id={id} inputMode="numeric" placeholder={t('e.g. 3')} ltr value={v.floor ?? ''} onChange={(e) => set('floor', numOrNull(e.target.value))} />}
        </Field>
      </div>
    </Card>
  );
}

function Step2({ v, set, errors }: StepProps) {
  const { t } = useT();
  return (
    <Card className="space-y-6 p-5">
      <div className="divide-y divide-line">
        <Counter label="Bedrooms" sub={v.unit_type === 'Studio' ? 'A studio counts as 1' : undefined} value={v.beds} onChange={(n) => set('beds', n)} min={0} />
        <Counter label="Bathrooms" value={v.baths} onChange={(n) => set('baths', n)} min={0} />
        <Counter label="Reception areas" sub="Living, dining" value={v.receptions} onChange={(n) => set('receptions', n)} />
        <Counter label="Balconies" value={v.balconies} onChange={(n) => set('balconies', n)} />
      </div>
      <Field label={t('Furnishing')} error={errOf(errors, 'furnishing', t)}>
        {() => <ChipGroup label={t('Furnishing')} options={FURNISHING} value={v.furnishing ? [v.furnishing] : []} onChange={(x) => set('furnishing', x[0])} />}
      </Field>
      <div>
        <FieldLabel optional>{t('Kitchen')}</FieldLabel>
        <ChipGroup label={t('Kitchen')} options={KITCHEN} value={v.kitchen ? [v.kitchen] : []} onChange={(x) => set('kitchen', x[0])} />
      </div>
      <div>
        <FieldLabel optional>{t('What does the apartment have?')}</FieldLabel>
        <ChipGroup multi label={t('What does the apartment have?')} options={AMENITIES} value={v.amenities} onChange={(x) => set('amenities', x)} />
      </div>
    </Card>
  );
}

function Step3({ v, set, errors }: StepProps) {
  const { t, lang } = useT();
  return (
    <Card className="space-y-6 p-5">
      <Field label={t('Monthly rent')} error={errOf(errors, 'monthly rent', t)} hint={v.rent && v.sqm ? t('About {x} per m²', { x: money(lang, v.rent / v.sqm) }) : undefined}>
        {(id, d) => (
          <Input id={id} aria-describedby={d} inputMode="numeric" ltr prefix="EGP" placeholder="15,000" value={v.rent ? num(v.rent) : ''} onChange={(e) => set('rent', numOrNull(e.target.value))} />
        )}
      </Field>
      <div className={cx('rounded-input bg-surface-alt px-3.5', errors.includes('deposit') && 'ring-2 ring-danger')}>
        <Counter label="Deposit" sub={v.rent ? `${money(lang, v.rent * v.deposit_months)}` : 'Months of rent'} value={v.deposit_months} onChange={(n) => set('deposit_months', n)} min={0} max={6} />
      </div>
      {errors.includes('deposit') && <p className="-mt-4 text-small text-danger">{t('Please add: {list}', { list: t('deposit') })}</p>}
      <div>
        <FieldLabel>{t('Minimum contract')}</FieldLabel>
        <ChipGroup label={t('Minimum contract')} options={MIN_CONTRACT} value={v.min_contract ? [v.min_contract] : []} onChange={(x) => set('min_contract', x[0] ?? '')} />
        {errors.includes('minimum contract') && <p className="mt-1.5 text-small text-danger">{t('Please add: {list}', { list: t('minimum contract') })}</p>}
      </div>
      <div>
        <FieldLabel>{t('Rent paid')}</FieldLabel>
        <ChipGroup label={t('Rent paid')} options={PAY_EVERY} value={v.pay_every ? [v.pay_every] : []} onChange={(x) => set('pay_every', x[0] ?? '')} />
        {errors.includes('rent paid') && <p className="mt-1.5 text-small text-danger">{t('Please add: {list}', { list: t('rent paid') })}</p>}
      </div>
      <Field label={t('Available from')} error={errOf(errors, 'available from', t)}>
        {(id, d) => <Input id={id} aria-describedby={d} type="date" ltr value={v.available_from} min={isoDate(new Date())} onChange={(e) => set('available_from', e.target.value)} />}
      </Field>
      <div>
        <FieldLabel optional>{t('Best for')}</FieldLabel>
        <ChipGroup multi label={t('Best for')} options={SUITS} value={v.suits} onChange={(x) => set('suits', x)} />
      </div>
      <SwitchRow label={t('Pets allowed')} checked={v.pets} onChange={(x) => set('pets', x)} />
      <Field label={t('Description')} optional>
        {(id) => (
          <Textarea id={id} rows={4} value={v.description} onChange={(e) => set('description', e.target.value)} placeholder={t('What makes it a good home: view, light, neighbours, what is nearby')} />
        )}
      </Field>
    </Card>
  );
}

/** Shrinks a photo to 1600 px wide JPEG before upload (phone photos are large). */
function shrink(file: File): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / img.width);
      const c = document.createElement('canvas');
      c.width = img.width * scale;
      c.height = img.height * scale;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      c.toBlob(
        (b) =>
          resolve(
            b
              ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', {
                  type: 'image/jpeg',
                })
              : file,
          ),
        'image/jpeg',
        0.82,
      );
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

function Step4({ v, set, errors, onUploading }: StepProps & { onUploading: (n: number) => void }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const onError = useErrorToast();
  const [uploading, setUploadingLocal] = useState(0);
  const setUploading = (n: number) => {
    setUploadingLocal(n);
    onUploading(n);
  };
  const add = async (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    setUploading(list.length);
    try {
      const urls = await Promise.all(list.map(async (f) => (await upload(await shrink(f))).url));
      set('photos', [...v.photos, ...urls].slice(0, 30));
    } catch (e) {
      onError(e);
    } finally {
      setUploading(0);
    }
  };
  return (
    <Card className="space-y-5 p-5">
      <InfoNote>{t('Add at least 3 photos: the living room, the bedrooms, the kitchen and the bathroom. The first photo is the cover.')}</InfoNote>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {v.photos.map((p, i) => (
          <div key={i} className="relative overflow-hidden rounded-input">
            <img src={p} alt={t('Photo {n} of {m}', { n: i + 1, m: v.photos.length })} className="aspect-[4/3] w-full object-cover" />
            {i === 0 && <span className="absolute start-2 top-2 rounded-full bg-ink/75 px-2 py-0.5 text-tiny font-semibold text-white">{t('Cover')}</span>}
            <button
              type="button"
              onClick={() =>
                set(
                  'photos',
                  v.photos.filter((_, k) => k !== i),
                )
              }
              aria-label={t('Remove photo')}
              className="absolute end-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-danger shadow"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-input border-2 border-dashed bg-tint/40 text-tint-ink hover:bg-tint"
        >
          {uploading ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> : <ImagePlus className="h-6 w-6" aria-hidden />}
          <span className="text-small font-semibold">{uploading ? t('Uploading {n} photos…', { n: uploading }) : t('Add photos')}</span>
        </button>
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => void add(e.target.files)} />
      {errors.includes('at least 3 photos') && <p className="text-small text-danger">{t('Please add: {list}', { list: t('at least 3 photos') })}</p>}
    </Card>
  );
}
