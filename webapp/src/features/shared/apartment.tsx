// Apartment bits used by every role: title, card, status pill, facts row, photo gallery.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bath, BedDouble, Building2, ChevronLeft, ChevronRight, Eye, Heart, ImageOff, MapPin, Maximize2 } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { perMonth } from '@/lib/format';
import { Pill, type Tone } from '@/components/ui';
import type { Apartment, ApartmentStatus } from '@/api/types';

/** "3-bedroom apartment" / "Studio" (English key pattern; Arabic handled by ar.json). */
export function aptTitle(t: (s: string, a?: Record<string, string | number>) => string, a: Pick<Apartment, 'unit_type' | 'beds'>) {
  if (!a.unit_type) return t('New apartment');
  if (a.unit_type === 'Studio') return t('Studio');
  return t('{n}-bedroom {type}', { n: a.beds, type: t(a.unit_type.toLowerCase()) });
}

const STATUS: Record<ApartmentStatus, [string, Tone]> = {
  draft: ['Draft', 'neutral'],
  awaiting_broker: ['Awaiting property manager', 'warn'],
  listed: ['Listed', 'info'],
  rented: ['Rented', 'success'],
  paused: ['Paused', 'neutral'],
};

export function StatusPill({ status }: { status: ApartmentStatus }) {
  const { t } = useT();
  const [label, tone] = STATUS[status];
  return <Pill tone={tone}>{t(label)}</Pill>;
}

export function Facts({ a, className }: { a: Apartment; className?: string }) {
  const { t } = useT();
  const items = [
    { icon: BedDouble, text: a.unit_type === 'Studio' ? t('Studio') : t('{n} beds', { n: a.beds }) },
    { icon: Bath, text: t('{n} baths', { n: a.baths }) },
    { icon: Maximize2, text: a.sqm ? `${a.sqm} m²` : '—' },
    { icon: Building2, text: a.floor != null ? t('Floor {n}', { n: a.floor }) : t('Floor —') },
  ];
  return (
    <div className={cx('flex flex-wrap gap-x-4 gap-y-1.5 text-small text-muted', className)}>
      {items.map((i) => (
        <span key={i.text} className="inline-flex items-center gap-1.5">
          <i.icon className="h-4 w-4" aria-hidden />
          <span className="ltr">{i.text}</span>
        </span>
      ))}
    </div>
  );
}

export function Cover({ a, className }: { a: Apartment; className?: string }) {
  const { t } = useT();
  if (!a.photos.length)
    return (
      <div className={cx('flex flex-col items-center justify-center gap-1 bg-tint text-tint-ink', className)}>
        <ImageOff className="h-6 w-6" aria-hidden />
        <span className="text-small">{t('No photos yet')}</span>
      </div>
    );
  return <img src={a.photos[0]} alt="" className={cx('object-cover', className)} loading="lazy" />;
}

/** Listing card for browsing. */
export function ApartmentCard({ a, to, saved, onSave, showStatus, label, viewTo }: { a: Apartment; to: string; saved?: boolean; onSave?: () => void; showStatus?: boolean; label?: { text: string; tone: Tone }; viewTo?: string }) {
  const { t, lang } = useT();
  return (
    <article className="group relative overflow-hidden rounded-card bg-card transition-shadow hover:shadow-[0_0_0_2px_#E2EEF2]">
      <Link to={to} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        <div className="relative">
          <Cover a={a} className="aspect-[4/3] w-full" />
          {label && (
            <span className="absolute start-3 top-3">
              <Pill tone={label.tone} className="shadow-sm ring-1 ring-white/60">
                {label.text}
              </Pill>
            </span>
          )}
        </div>
        <div className="p-4">
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 truncate text-title text-ink">{aptTitle(t, a)}</h3>
            {showStatus && <StatusPill status={a.status} />}
          </div>
          <p className="mt-1 flex items-center gap-1 text-small text-muted">
            <MapPin className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">{t(a.area_name)}</span>
          </p>
          <Facts a={a} className="mt-3" />
          <div className="mt-3 flex items-end justify-between gap-2">
            <span className="text-h2 text-accent-deep">{a.rent ? perMonth(lang, a.rent) : t('Rent not set')}</span>
            {a.furnishing && <span className="text-small text-muted">{t(a.furnishing)}</span>}
          </div>
        </div>
      </Link>
      {viewTo && (
        <Link
          to={viewTo}
          className="absolute end-3 top-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-white/90 px-3 text-small font-semibold text-accent shadow hover:bg-white"
        >
          <Eye className="h-4 w-4" aria-hidden />
          {t('View listing')}
        </Link>
      )}
      {onSave && (
        <button
          type="button"
          onClick={onSave}
          aria-pressed={saved}
          aria-label={saved ? t('Remove from saved') : t('Save')}
          className="absolute end-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 shadow hover:bg-white"
        >
          <Heart className={cx('h-5 w-5', saved ? 'fill-danger text-danger' : 'text-ink')} aria-hidden />
        </button>
      )}
    </article>
  );
}

/** Big photo with thumbnails and arrows. */
export function Gallery({ a }: { a: Apartment }) {
  const { t, ar } = useT();
  const [i, setI] = useState(0);
  if (!a.photos.length) return <Cover a={a} className="aspect-[16/9] w-full rounded-card" />;
  const n = a.photos.length;
  const Prev = ar ? ChevronRight : ChevronLeft;
  const Next = ar ? ChevronLeft : ChevronRight;
  return (
    <div>
      <div className="relative overflow-hidden rounded-card bg-ink">
        <img src={a.photos[i]} alt={t('Photo {n} of {m}', { n: i + 1, m: n })} className="aspect-[16/9] w-full object-cover" />
        {n > 1 && (
          <>
            <button type="button" aria-label={t('Previous photo')} onClick={() => setI((i - 1 + n) % n)} className="absolute start-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow">
              <Prev className="h-5 w-5" aria-hidden />
            </button>
            <button type="button" aria-label={t('Next photo')} onClick={() => setI((i + 1) % n)} className="absolute end-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow">
              <Next className="h-5 w-5" aria-hidden />
            </button>
            <span className="ltr absolute bottom-3 end-3 rounded-full bg-ink/70 px-2.5 py-1 text-small font-semibold text-white">
              {i + 1} / {n}
            </span>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {a.photos.map((p, k) => (
            <button key={p + k} type="button" onClick={() => setI(k)} aria-label={t('Photo {n} of {m}', { n: k + 1, m: n })} className={cx('shrink-0 overflow-hidden rounded-button border-2', k === i ? 'border-accent' : 'border-transparent')}>
              <img src={p} alt="" className="h-16 w-24 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
