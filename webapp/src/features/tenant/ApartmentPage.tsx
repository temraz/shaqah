// An apartment's page for tenants: photos, facts, terms, the broker, and "Request a visit".
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BadgePercent, CalendarCheck, CalendarDays, Check, Eye, FileClock, Heart, MapPin, PawPrint, Phone, Repeat, ShieldCheck, Users, Wallet } from 'lucide-react';
import { MoneyBreakdown } from '@/features/shared/MoneyBreakdown';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { SLOTS, SLOT_HOURS } from '@/lib/choices';
import { dateLabel, isoDate, money, perMonth } from '@/lib/format';
import { Avatar, Button, Card, ChipGroup, EmptyState, Field, InfoNote, Modal, Pill, Textarea, useToast } from '@/components/ui';
import { MapView } from '@/components/MapView';
import { PageHeader } from '@/layouts/PageHeader';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post, put } from '@/api/client';
import { useErrorToast } from '@/api/hooks';
import { useMe } from '@/api/session';
import { Facts, Gallery, aptTitle } from '@/features/shared/apartment';
import type { Apartment, MoveIn, Visit } from '@/api/types';
import { LoadingView } from '@/components/ui';
import { usePageTitle } from '@/lib/seo';

interface PageData {
  apartment: Apartment;
  broker?: { id: string; name: string; phone?: string };
  move_in: MoveIn;
  saved?: boolean;
  my_visit?: Visit;
}

export function ApartmentPage({ base = '/apartments' }: { base?: string }) {
  const { id } = useParams();
  const { t, lang } = useT();
  const me = useMe();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const onError = useErrorToast();
  const [visitOpen, setVisitOpen] = useState(false);
  const [params] = useSearchParams();
  const q = useQuery({ queryKey: ['apartment', id, me?.id], queryFn: () => get<PageData>(`/apartments/${id}`) });
  const seen = q.data?.apartment;
  usePageTitle(seen && seen.status !== 'draft' ? t('{what} for rent in {area}', { what: aptTitle(t, seen), area: t(seen.area_short) }) : undefined);
  const toggleSave = useMutation({
    mutationFn: (on: boolean) => (on ? put(`/me/saved/${id}`) : del(`/me/saved/${id}`)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['apartment', id] });
      void qc.invalidateQueries({ queryKey: ['saved'] });
    },
    onError,
  });
  if (q.isLoading) return <LoadingView />;
  const a = q.data?.apartment;
  // The apartment's broker and owner get their own working page, unless they ask for the public view.
  // Inside their own account (base /owner or /broker) they see the tenant view as a preview.
  if (a && me && !params.has('public') && base !== '/owner' && base !== '/broker') {
    if (me.role === 'broker' && a.broker_id === me.id) return <Navigate to={`/broker/apartments/${a.id}`} replace />;
    if (me.role === 'owner' && a.owner_id === me.id) return <Navigate to={`/owner/apartments/${a.id}`} replace />;
  }
  if (!a || a.status === 'draft')
    return (
      <EmptyState
        icon={MapPin}
        title="Apartment not found"
        action={
          <Link to={base} className="font-semibold text-accent">
            {t('Back to apartments')}
          </Link>
        }
      />
    );

  const broker = q.data?.broker;
  const isTenant = me?.role === 'tenant';
  const preview = me?.role === 'owner' && a.owner_id === me.id ? `/owner/apartments/${a.id}` : me?.role === 'broker' && a.broker_id === me.id ? `/broker/apartments/${a.id}` : undefined;
  const saved = !!q.data?.saved;
  const myVisit = q.data?.my_visit;
  const available = a.status === 'listed';

  const ask = () => {
    if (!me) return nav(`/login?next=${encodeURIComponent(loc.pathname)}`);
    setVisitOpen(true);
  };

  return (
    <div className={base === '/apartments' ? 'mx-auto max-w-page px-4 py-6 md:px-6 md:py-8' : ''}>
      <PageHeader back={preview ?? base} title={aptTitle(t, a)} sub={t(a.area_name)} />
      {preview && (
        <InfoNote icon={Eye} className="mb-5">
          {t('This is how tenants see your apartment.')}{' '}
          <Link to={preview} className="font-semibold text-accent hover:underline">
            {t('Back to your apartment')}
          </Link>
        </InfoNote>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Gallery a={a} />
          <Card className="p-5">
            <Facts a={a} className="!text-body" />
            {a.description && <p className="mt-4 text-body leading-relaxed text-ink">{a.description}</p>}
          </Card>
          <Card className="p-5">
            <h2 className="text-h2">{t('Rooms and features')}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['Bedrooms', a.beds],
                ['Bathrooms', a.baths],
                ['Reception areas', a.receptions],
                ['Balconies', a.balconies],
              ].map(([k, v]) => (
                <div key={k} className="rounded-button bg-surface-alt p-3">
                  <div className="text-small text-muted">{t(String(k))}</div>
                  <div className="text-[18px] font-semibold">{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {a.furnishing && <Pill tone="info">{t(a.furnishing)}</Pill>}
              {a.kitchen && <Pill tone="info">{t(a.kitchen)}</Pill>}
              {a.amenities.map((x) => (
                <Pill key={x} icon={Check}>
                  {t(x)}
                </Pill>
              ))}
              {a.pets && <Pill icon={PawPrint}>{t('Pets allowed')}</Pill>}
            </div>
          </Card>
          {a.lat != null && a.lng != null && (
            <Card className="p-5">
              <h2 className="text-h2">{t('Location')}</h2>
              <p className="mb-3 mt-1 text-small text-muted">{t('Approximate location. The property manager shares the exact address when the visit is confirmed.')}</p>
              <MapView lat={a.lat} lng={a.lng} zoom={14} pin={{ lat: a.lat, lng: a.lng }} label={t('Location')} className="h-64" />
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          <Card className="p-5 lg:sticky lg:top-24">
            <div className="text-[26px] font-bold text-accent-deep">{a.rent ? perMonth(lang, a.rent) : '—'}</div>
            <ul className="mt-3 divide-y divide-line">
              {(
                [
                  [FileClock, t('Minimum contract'), t(a.min_contract)],
                  [Repeat, t('Rent paid'), t(a.pay_every)],
                  [CalendarCheck, t('Available from'), a.available_from <= isoDate(new Date()) ? t('Now') : dateLabel(lang, a.available_from)],
                  ...(a.suits.length > 0 ? [[Users, t('Best for'), a.suits.map((s) => t(s)).join('، ')] as const] : []),
                ] as const
              ).map(([Icon, k, v]) => (
                <li key={k} className="flex items-center gap-3 py-2.5 text-body">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="flex-1 text-label">{k}</span>
                  <span className="text-end font-semibold text-ink">{v}</span>
                </li>
              ))}
            </ul>
            {a.rent && q.data?.move_in ? <MoveInCosts a={a} m={q.data.move_in} /> : null}
            {!available ? (
              <InfoNote tone="warn" className="mt-4">
                {t('This apartment is not available right now.')}
              </InfoNote>
            ) : myVisit ? (
              <InfoNote tone="success" icon={CalendarCheck} className="mt-4">
                {t(myVisit.status === 'new' ? 'Visit requested for {d}. The property manager will confirm soon.' : 'Visit confirmed for {d}.', {
                  d: `${dateLabel(lang, myVisit.date)} · ${t(myVisit.slot)}`,
                })}
              </InfoNote>
            ) : me && !isTenant ? (
              <InfoNote className="mt-4">{t('Sign in with a tenant account to request a visit.')}</InfoNote>
            ) : (
              <Button block className="mt-4" icon={CalendarDays} onClick={ask}>
                {t('Request a visit')}
              </Button>
            )}
            {isTenant && (
              <Button variant="secondary" block className={saved ? 'mt-2 !border-danger/40 !text-danger' : 'mt-2'} aria-pressed={saved} onClick={() => toggleSave.mutate(!saved)}>
                <span className="inline-flex items-center gap-2">
                  <Heart className={saved ? 'h-5 w-5 fill-danger text-danger' : 'h-5 w-5'} aria-hidden />
                  {saved ? t('Saved apartment') : t('Save')}
                </span>
              </Button>
            )}
          </Card>
          {broker && (
            <Card className="p-5">
              <p className="text-small font-semibold text-muted">{t('Your property manager for this apartment')}</p>
              <div className="mt-3 flex items-center gap-3">
                <Avatar name={broker.name} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="text-body font-semibold">{broker.name}</div>
                  <div className="inline-flex items-center gap-1 text-small text-success">
                    <ShieldCheck className="h-4 w-4" aria-hidden />
                    {t('Verified by Shaqah')}
                  </div>
                </div>
              </div>
              <p className="mt-3 text-small text-muted">{t('Once you request a visit, the property manager confirms the time and shows you the apartment.')}</p>
              {myVisit && myVisit.status !== 'new' && broker.phone && (
                <a href={`tel:${broker.phone}`} className="mt-3 inline-flex items-center gap-2 text-body font-semibold text-accent">
                  <Phone className="h-4 w-4" aria-hidden />
                  <span className="ltr">{broker.phone}</span>
                </a>
              )}
            </Card>
          )}
        </aside>
      </div>
      {me && <VisitModal open={visitOpen} onClose={() => setVisitOpen(false)} a={a} />}
    </div>
  );
}

function VisitModal({ open, onClose, a }: { open: boolean; onClose: () => void; a: Apartment }) {
  const { t, lang } = useT();
  const toast = useToast();
  const qc = useQueryClient();
  const onError = useErrorToast();
  const send = useMutation({
    mutationFn: (body: { date: string; slot: string; note: string }) => post(`/apartments/${a.id}/visits`, body),
    onSuccess: () => {
      toast(t('Visit requested. The property manager will confirm the time.'));
      void qc.invalidateQueries({ queryKey: ['apartment', a.id] });
      void qc.invalidateQueries({ queryKey: ['visits'] });
      onClose();
    },
    onError,
  });
  const days = Array.from({ length: 10 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i + 1);
    return isoDate(d);
  });
  const [date, setDate] = useState(days[0]);
  const [slot, setSlot] = useState('Evening');
  const [note, setNote] = useState('');
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Request a visit')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button loading={send.isPending} onClick={() => send.mutate({ date, slot, note: note.trim() })}>
            {t('Send request')}
          </Button>
        </>
      }
    >
      <p className="text-body text-muted">{t('Pick a day and a time that suit you. The property manager confirms or suggests another time.')}</p>
      <div className="mt-4">
        <p className="mb-2 text-small font-semibold text-label">{t('Day')}</p>
        <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label={t('Day')}>
          {days.map((d) => {
            const on = d === date;
            const dt = new Date(d);
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setDate(d)}
                className={cx('flex w-16 shrink-0 flex-col items-center rounded-input border py-2', on ? 'border-accent bg-accent text-white' : 'border-border bg-card text-ink hover:bg-surface-alt')}
              >
                <span className="text-tiny font-semibold">{dt.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short' })}</span>
                <span className="ltr text-[18px] font-bold">{dt.getDate()}</span>
                <span className="text-tiny">{dt.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { month: 'short' })}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-4">
        <p className="mb-2 text-small font-semibold text-label">{t('Time')}</p>
        <ChipGroup options={SLOTS} value={[slot]} onChange={(v) => setSlot(v[0])} labelFor={(o) => `${t(o)} · ${t(SLOT_HOURS[o])}`} label={t('Time')} />
      </div>
      <div className="mt-4">
        <Field label={t('Note to the property manager')} optional>
          {(id) => <Textarea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. who is coming, when you want to move in')} />}
        </Field>
      </div>
    </Modal>
  );
}

/** Everything the tenant pays before moving in, spelled out. */
function MoveInCosts({ a, m }: { a: Apartment; m: MoveIn }) {
  const { t, lang } = useT();
  return (
    <MoneyBreakdown
      className="mt-4"
      title={t('What you pay to move in')}
      lines={[
        { icon: Wallet, label: t(m.first_months === 1 ? 'First month rent' : 'First payment ({n} months)', { n: m.first_months }), amount: m.first },
        { icon: ShieldCheck, label: t('Deposit ({n} months)', { n: a.deposit_months }), sub: t('Refunded when you leave, minus any damage'), amount: m.deposit },
        {
          icon: BadgePercent,
          label: t('Platform fee ({p}% of a year’s rent)', { p: m.commission_pct }),
          sub: t('{x} × 12 months × {p}%', { x: money(lang, m.rent), p: m.commission_pct }),
          amount: m.commission,
        },
      ]}
      totalLabel={t('Total to move in')}
      total={m.total}
      foot={t('After that you pay {x} {every}.', { x: money(lang, m.rent * m.first_months), every: t(a.pay_every === 'Monthly' ? 'every month' : a.pay_every.toLowerCase()) })}
    />
  );
}
