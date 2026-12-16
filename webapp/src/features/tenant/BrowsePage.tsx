// Browse apartments for rent. Public at /apartments, and the tenant's home.
// The filters follow the owner's listing steps: the apartment and where it is, rooms and
// furnishing, rent and terms.
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { AREA_SHORTS } from '@/lib/areas';
import { AMENITIES, FURNISHING, KITCHEN, MIN_CONTRACT, PAY_EVERY, SUITS, UNIT_TYPES } from '@/lib/choices';
import { num } from '@/lib/format';
import { ChipGroup, EmptyState, FieldLabel, Select, Skeleton, SwitchRow } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import { useSaved } from '@/api/hooks';
import { ApartmentCard } from '@/features/shared/apartment';
import { usePageTitle } from '@/lib/seo';
import type { Apartment } from '@/api/types';

const BEDS = ['1', '2', '3', '4+'];
const BATHS = ['1+', '2+', '3+'];
const MAX_RENT = [10000, 15000, 20000, 30000, 50000];
const MIN_SQM = [60, 90, 120, 160, 200];
const FLOORS = ['Ground floor', '1st to 5th', '6th and up'];
const AVAILABLE = ['Now', 'Within a month'];
const CONTRACT_MONTHS: Record<string, number> = { '6 months': 6, '1 year': 12, '2 years': 24, '3 years': 36 };
const SORTS = ['Newest', 'Lowest rent', 'Highest rent', 'Largest'];
const SORT_KEY: Record<string, string> = { Newest: 'newest', 'Lowest rent': 'rent_asc', 'Highest rent': 'rent_desc', Largest: 'largest' };

interface Filters {
  types: string[];
  area: string;
  addressKind: string[];
  minSqm: number;
  floors: string[];
  beds: string[];
  baths: string;
  furnishing: string[];
  kitchen: string[];
  amenities: string[];
  maxRent: number;
  minContract: string;
  payEvery: string[];
  available: string;
  suits: string[];
  pets: boolean;
}

const EMPTY: Filters = {
  types: [],
  area: '',
  addressKind: [],
  minSqm: 0,
  floors: [],
  beds: [],
  baths: '',
  furnishing: [],
  kitchen: [],
  amenities: [],
  maxRent: 0,
  minContract: '',
  payEvery: [],
  available: '',
  suits: [],
  pets: false,
};

/** The filters as GET /apartments query parameters (the API filters with its "listed" indexes). */
function toQuery(f: Filters, sort: string): string {
  const q = new URLSearchParams({ sort: SORT_KEY[sort] });
  const add = (k: string, v: string | number | boolean | string[]) => {
    const s = Array.isArray(v) ? v.join(',') : String(v);
    if (s && s !== '0' && s !== 'false') q.set(k, s);
  };
  add('area', f.area);
  add('types', f.types);
  add('address_kind', f.addressKind);
  add('min_sqm', f.minSqm);
  add('floors', f.floors);
  add('beds', f.beds);
  add('baths', f.baths);
  add('furnishing', f.furnishing);
  add('kitchen', f.kitchen);
  add('amenities', f.amenities);
  add('max_rent', f.maxRent);
  add('min_contract_months', f.minContract ? CONTRACT_MONTHS[f.minContract] : 0);
  add('pay_every', f.payEvery);
  add('available', f.available === 'Now' ? 'now' : f.available === 'Within a month' ? 'month' : '');
  add('suits', f.suits);
  if (f.pets) q.set('pets', '1');
  return q.toString();
}

/** A titled group of filters that opens and closes, like the owner's steps. */
function Group({ title, count, open, onToggle, children }: { title: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="border-b border-line py-3 last:border-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2 py-1 text-start">
        <span className="flex-1 text-body font-semibold text-ink">{t(title)}</span>
        {count > 0 && <span className="rounded-full bg-accent px-2 text-tiny font-bold text-white">{count}</span>}
        <ChevronDown className={cx('h-5 w-5 text-muted transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && <div className="mt-3 space-y-4">{children}</div>}
    </div>
  );
}

export function BrowsePage({ base = '/apartments', preset, title, below }: { base?: string; preset?: Partial<Filters>; title?: string; below?: ReactNode }) {
  const { t } = useT();
  const [params] = useSearchParams();
  const [f, setF] = useState<Filters>({ ...EMPTY, area: params.get('area') ?? '', ...preset });
  usePageTitle(base === '/apartments' && !title ? t('Apartments for rent') : undefined);
  const [sort, setSort] = useState('Newest');
  const [showFilters, setShowFilters] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({ place: true, rooms: true, terms: false });
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((x) => ({ ...x, [k]: v }));
  const saved = useSaved();

  const counts = {
    place: f.types.length + (f.area ? 1 : 0) + f.addressKind.length + (f.minSqm ? 1 : 0) + f.floors.length,
    rooms: f.beds.length + (f.baths ? 1 : 0) + f.furnishing.length + f.kitchen.length + f.amenities.length,
    terms: (f.maxRent ? 1 : 0) + (f.minContract ? 1 : 0) + f.payEvery.length + (f.available ? 1 : 0) + f.suits.length + (f.pets ? 1 : 0),
  };
  const active = counts.place + counts.rooms + counts.terms;

  const q = useInfiniteList<Apartment, { items: Apartment[]; total: number }>(['apartments', toQuery(f, sort)], `/apartments?${toQuery(f, sort)}`, { pick: (p) => p.items });
  const list = q.items;

  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const filters = (
    <div>
      <div className="flex items-center gap-2 pb-2">
        <h2 className="flex-1 text-title">{t('Filters')}</h2>
        {active > 0 && (
          <button type="button" onClick={() => setF(EMPTY)} className="inline-flex items-center gap-1 text-small font-semibold text-accent">
            <X className="h-4 w-4" aria-hidden />
            {t('Clear all')}
          </button>
        )}
      </div>

      <div className="border-b border-line pb-4 pt-1">
        <FieldLabel htmlFor="f-sort">{t('Sort by')}</FieldLabel>
        <Select id="f-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          {SORTS.map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </Select>
      </div>

      <Group title="The apartment and where it is" count={counts.place} open={open.place} onToggle={() => toggle('place')}>
        <div>
          <FieldLabel>{t('Apartment type')}</FieldLabel>
          <ChipGroup multi options={UNIT_TYPES} value={f.types} onChange={(v) => set('types', v)} label={t('Apartment type')} />
        </div>
        <div>
          <FieldLabel htmlFor="f-area">{t('City / area')}</FieldLabel>
          <Select id="f-area" value={f.area} onChange={(e) => set('area', e.target.value)}>
            <option value="">{t('All areas')}</option>
            {AREA_SHORTS.map((s) => (
              <option key={s} value={s}>
                {t(s)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <FieldLabel>{t('Compound or street')}</FieldLabel>
          <ChipGroup multi options={['Compound', 'Street']} value={f.addressKind} onChange={(v) => set('addressKind', v)} label={t('Compound or street')} />
        </div>
        <div>
          <FieldLabel htmlFor="f-sqm">{t('Area')}</FieldLabel>
          <Select id="f-sqm" value={f.minSqm} onChange={(e) => set('minSqm', Number(e.target.value))}>
            <option value={0}>{t('Any size')}</option>
            {MIN_SQM.map((n) => (
              <option key={n} value={n}>
                {t('{n} m² or more', { n })}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <FieldLabel>{t('Floor')}</FieldLabel>
          <ChipGroup multi options={FLOORS} value={f.floors} onChange={(v) => set('floors', v)} label={t('Floor')} />
        </div>
      </Group>

      <Group title="Rooms and furnishing" count={counts.rooms} open={open.rooms} onToggle={() => toggle('rooms')}>
        <div>
          <FieldLabel>{t('Bedrooms')}</FieldLabel>
          <ChipGroup multi options={BEDS} value={f.beds} onChange={(v) => set('beds', v)} label={t('Bedrooms')} />
        </div>
        <div>
          <FieldLabel>{t('Bathrooms')}</FieldLabel>
          <ChipGroup options={BATHS} value={f.baths ? [f.baths] : []} onChange={(v) => set('baths', f.baths === v[0] ? '' : v[0])} label={t('Bathrooms')} />
        </div>
        <div>
          <FieldLabel>{t('Furnishing')}</FieldLabel>
          <ChipGroup multi options={FURNISHING} value={f.furnishing} onChange={(v) => set('furnishing', v)} label={t('Furnishing')} />
        </div>
        <div>
          <FieldLabel>{t('Kitchen')}</FieldLabel>
          <ChipGroup multi options={KITCHEN} value={f.kitchen} onChange={(v) => set('kitchen', v)} label={t('Kitchen')} />
        </div>
        <div>
          <FieldLabel>{t('Must have')}</FieldLabel>
          <ChipGroup multi options={AMENITIES} value={f.amenities} onChange={(v) => set('amenities', v)} label={t('Must have')} />
        </div>
      </Group>

      <Group title="Rent and terms" count={counts.terms} open={open.terms} onToggle={() => toggle('terms')}>
        <div>
          <FieldLabel htmlFor="f-rent">{t('Max rent per month')}</FieldLabel>
          <Select id="f-rent" value={f.maxRent} onChange={(e) => set('maxRent', Number(e.target.value))}>
            <option value={0}>{t('Any rent')}</option>
            {MAX_RENT.map((r) => (
              <option key={r} value={r}>
                {t('Up to EGP {n}', { n: num(r) })}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <FieldLabel>{t('Contract I want')}</FieldLabel>
          <ChipGroup options={MIN_CONTRACT} value={f.minContract ? [f.minContract] : []} onChange={(v) => set('minContract', f.minContract === v[0] ? '' : v[0])} label={t('Contract I want')} />
        </div>
        <div>
          <FieldLabel>{t('Rent paid')}</FieldLabel>
          <ChipGroup multi options={PAY_EVERY} value={f.payEvery} onChange={(v) => set('payEvery', v)} label={t('Rent paid')} />
        </div>
        <div>
          <FieldLabel>{t('Available from')}</FieldLabel>
          <ChipGroup options={AVAILABLE} value={f.available ? [f.available] : []} onChange={(v) => set('available', f.available === v[0] ? '' : v[0])} label={t('Available from')} />
        </div>
        <div>
          <FieldLabel>{t('Best for')}</FieldLabel>
          <ChipGroup multi options={SUITS} value={f.suits} onChange={(v) => set('suits', v)} label={t('Best for')} />
        </div>
        <SwitchRow label={t('Pets allowed')} checked={f.pets} onChange={(v) => set('pets', v)} />
      </Group>
    </div>
  );

  return (
    <div className={base === '/apartments' || title ? 'mx-auto max-w-page px-4 py-6 md:px-6 md:py-8' : ''}>
      <PageHeader title={title ?? t('Apartments for rent')} sub={t(title ? '{n} apartments available' : '{n} apartments available in Cairo and Giza', { n: q.first?.total ?? 0 })} />
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-card bg-card p-5">{filters}</div>
        </aside>
        <div>
          <div className="mb-4 flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-body font-semibold lg:hidden"
              aria-expanded={showFilters}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              {t('Filters')}
              {active > 0 && <span className="rounded-full bg-accent px-1.5 text-tiny font-bold text-white">{active}</span>}
            </button>
          </div>
          {showFilters && <div className="mb-4 rounded-card bg-card p-5 lg:hidden">{filters}</div>}
          {q.isLoading ? (
            <Skeleton rows={3} />
          ) : list.length === 0 ? (
            <EmptyState icon={Search} title="No apartments match" sub="Try removing some filters." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((a) => (
                <ApartmentCard key={a.id} a={a} to={`${base}/${a.id}`} saved={saved?.ids.includes(a.id)} onSave={saved ? () => saved.toggle(a.id) : undefined} />
              ))}
            </div>
          )}
          <LoadMore list={q} />
          {below}
        </div>
      </div>
    </div>
  );
}
