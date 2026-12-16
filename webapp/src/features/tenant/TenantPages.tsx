// Tenant: saved apartments and visit requests.
import { Link } from 'react-router-dom';
import { CalendarDays, Heart, Phone } from 'lucide-react';
import { useT } from '@/i18n';
import { dateLabel } from '@/lib/format';
import { SLOT_HOURS } from '@/lib/choices';
import { Button, ButtonLink, Card, EmptyState, Pill, type Tone } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { post } from '@/api/client';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import { useErrorToast, useSaved } from '@/api/hooks';
import { Skeleton } from '@/components/ui';
import { ApartmentCard, Cover, aptTitle } from '@/features/shared/apartment';
import type { Apartment, Visit, VisitStatus } from '@/api/types';

export function SavedPage() {
  const { t } = useT();
  const saved = useSaved();
  const q = useInfiniteList<Apartment>(['saved', 'list'], '/me/saved');
  if (!saved || q.isLoading) return <Skeleton rows={3} />;
  const list = q.items;
  return (
    <>
      <PageHeader title={t('Saved apartments')} />
      {list.length === 0 ? (
        <EmptyState icon={Heart} title="Nothing saved yet" sub="Tap the heart on an apartment to keep it here." action={<ButtonLink to="/tenant">{t('Browse apartments')}</ButtonLink>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => (
            <ApartmentCard key={a.id} a={a} to={`/tenant/apartments/${a.id}`} saved onSave={() => saved.toggle(a.id)} />
          ))}
        </div>
      )}
      <LoadMore list={q} />
    </>
  );
}

export const VISIT_STATUS: Record<VisitStatus, [string, Tone]> = {
  new: ['Waiting for property manager', 'warn'],
  confirmed: ['Confirmed', 'success'],
  done: ['Visited', 'info'],
  cancelled: ['Cancelled', 'neutral'],
};

export function MyVisitsPage() {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const onError = useErrorToast();
  const q = useInfiniteList<{ visit: Visit; apartment: Apartment; broker_name: string | null; broker_phone: string | null }>(['visits'], '/me/visits');
  const cancel = useMutation({
    mutationFn: (id: string) => post(`/visits/${id}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['visits'] }),
    onError,
  });
  if (q.isLoading) return <Skeleton rows={3} />;
  const visits = q.items;
  return (
    <>
      <PageHeader title={t('My visits')} sub={t('Visit requests you sent and their status.')} />
      {visits.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No visits yet" sub="Find an apartment you like and request a visit." action={<ButtonLink to="/tenant">{t('Browse apartments')}</ButtonLink>} />
      ) : (
        <ul className="space-y-3">
          {visits.map(({ visit: v, apartment: a, broker_name, broker_phone }) => {
            const broker = broker_name ? { name: broker_name, phone: broker_phone ?? '' } : null;
            const [label, tone] = VISIT_STATUS[v.status];
            return (
              <li key={v.id}>
                <Card className="flex flex-col gap-4 sm:flex-row">
                  <Link to={`/tenant/apartments/${a.id}`} className="shrink-0">
                    <Cover a={a} className="h-28 w-full rounded-tile sm:w-40" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/tenant/apartments/${a.id}`} className="text-title hover:underline">
                        {aptTitle(t, a)}
                      </Link>
                      <Pill tone={tone}>{t(label)}</Pill>
                    </div>
                    <p className="text-small text-muted">{t(a.area_name)}</p>
                    <p className="mt-2 flex items-center gap-1.5 text-body text-ink">
                      <CalendarDays className="h-4 w-4 text-muted" aria-hidden />
                      {dateLabel(lang, v.date)} · {t(v.slot)} <span className="ltr text-small text-muted">({t(SLOT_HOURS[v.slot])})</span>
                    </p>
                    {broker && (
                      <p className="mt-1 text-small text-muted">
                        {t('Property manager: {name}', { name: broker.name })}
                        {v.status === 'confirmed' && broker.phone && (
                          <a href={`tel:${broker.phone}`} className="ms-2 inline-flex items-center gap-1 font-semibold text-accent">
                            <Phone className="h-3.5 w-3.5" aria-hidden />
                            <span className="ltr">{broker.phone}</span>
                          </a>
                        )}
                      </p>
                    )}
                  </div>
                  {(v.status === 'new' || v.status === 'confirmed') && (
                    <div className="sm:self-center">
                      <Button variant="danger" size="sm" onClick={() => cancel.mutate(v.id)}>
                        {t('Cancel visit')}
                      </Button>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <LoadMore list={q} />
    </>
  );
}
