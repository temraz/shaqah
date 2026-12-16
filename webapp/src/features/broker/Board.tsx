// The broker's deal board: one column per stage, cards you drag between columns (like a task board),
// and a click opens the card to edit it. New visit requests sit in their own first column.
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, CalendarDays, ExternalLink, FileSignature, GripVertical, Handshake, MessageSquarePlus, Phone, StickyNote, XCircle } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { SLOTS, SLOT_HOURS } from '@/lib/choices';
import { dateLabel, digitsOnly, isoDate, money, num, perMonth } from '@/lib/format';
import { Avatar, Button, ChipGroup, ConfirmDialog, Field, Input, LoadingView, Modal, Pill, Textarea, useToast } from '@/components/ui';
import { get, patch, post } from '@/api/client';
import { useAct } from '@/api/hooks';
import { aptTitle } from '@/features/shared/apartment';
import { BOARD_STAGES, type Apartment, type Board, type Contract, type DealCommission, type Opportunity, type Stage, type Visit } from '@/api/types';
import { STAGE_TONE, StagePill, useNoteText } from './stage';
import { CommissionProofNote, WinDealModal } from './WinDeal';

const DOT: Record<string, string> = { info: 'bg-accent', warn: 'bg-gold', success: 'bg-success', neutral: 'bg-muted', danger: 'bg-danger' };
type Drag = { kind: 'opp' | 'visit'; id: string };
type Ghost = { key: Drag; x: number; y: number; dx: number; dy: number; w: number; html: string };

/** The column under the pointer (columns carry data-stage). */
function stageAt(x: number, y: number): Stage | null {
  const el = document.elementsFromPoint(x, y).find((e) => (e as HTMLElement).dataset?.stage) as HTMLElement | undefined;
  return (el?.dataset.stage as Stage) ?? null;
}

/** Confirms a visit request and opens an opportunity on the apartment. */
export function TakeOverModal({ v, onClose, stay }: { v: Visit | null; onClose: () => void; stay?: boolean }) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const toast = useToast();
  const act = useAct();
  const [date, setDate] = useState(v?.date ?? '');
  const [slot, setSlot] = useState(v?.slot ?? 'Evening');
  return (
    <Modal
      open={!!v}
      onClose={onClose}
      title={t('Confirm the visit')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            icon={Handshake}
            loading={act.isPending}
            onClick={() =>
              act.mutate(
                async () => {
                  const o = await post<Opportunity>(`/visits/${v!.id}/take-over`, { date: date || v!.date, slot });
                  toast(t('Visit confirmed and opportunity opened'));
                  onClose();
                  if (!stay) nav(`/broker/opportunities/${o.id}`);
                },
              )
            }
          >
            {t('Confirm and open opportunity')}
          </Button>
        </>
      }
    >
      {v && (
        <>
          <p className="text-body text-muted">{t('The tenant asked for {d}. Keep it or suggest another time; the tenant is notified either way.', { d: `${dateLabel(lang, v.date)} · ${t(v.slot)}` })}</p>
          {v.note && <p className="mt-3 rounded-input bg-surface-alt p-3 text-small italic text-muted">“{v.note}”</p>}
          <div className="mt-4">
            <p className="mb-2 text-small font-semibold text-label">{t('Day')}</p>
            <Input type="date" ltr value={date || v.date} min={isoDate(new Date())} onChange={(e) => setDate(e.target.value)} aria-label={t('Day')} />
          </div>
          <div className="mt-4">
            <p className="mb-2 text-small font-semibold text-label">{t('Time')}</p>
            <ChipGroup options={SLOTS} value={[slot]} onChange={(x) => setSlot(x[0])} labelFor={(o) => `${t(o)} · ${t(SLOT_HOURS[o])}`} label={t('Time')} />
          </div>
        </>
      )}
    </Modal>
  );
}

/** Asks why the deal was lost; lost deals leave the board for the Lost page. */
export function LostDialog({ o, onClose }: { o: Opportunity | null; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const act = useAct();
  return (
    <ConfirmDialog
      open={!!o}
      onClose={onClose}
      title="Mark this deal as lost?"
      body={t('It leaves the board and moves to Lost deals, where you can reopen it any time.')}
      note="Why was it lost?"
      noteRequired
      confirmLabel="Mark as lost"
      danger
      onConfirm={(reason) => act.mutateAsync(() => post(`/opportunities/${o!.id}/lost`, { reason })).then(() => toast(t('Moved to Lost deals')))}
    />
  );
}

/** Create, continue or view the lease for a deal. */
export function ContractButton({ o, block }: { o: Opportunity; block?: boolean }) {
  const { t } = useT();
  const nav = useNavigate();
  const act = useAct();
  const c = o.contract && o.contract.status !== 'ended' ? o.contract : null;
  if (c?.status === 'active')
    return (
      <Button variant="secondary" icon={FileSignature} block={block} onClick={() => nav(`/broker/contracts/${c.id}`)}>
        {t('View contract')}
      </Button>
    );
  if (c)
    return (
      <Button variant="soft" icon={FileSignature} block={block} onClick={() => nav(`/broker/contracts/${c.id}`)}>
        {t('Continue contract draft')}
      </Button>
    );
  if (o.stage === 'Lost') return null;
  return (
    <Button icon={FileSignature} block={block} loading={act.isPending} onClick={() => act.mutate(async () => nav(`/broker/contracts/${(await post<Contract>(`/opportunities/${o.id}/contract`)).id}`))}>
      {t('Create contract')}
    </Button>
  );
}

/** Everything about one deal, editable in place: stage, visit time, offer, notes. */
export interface DealData {
  opportunity: Opportunity;
  apartment: Apartment;
  owner: { name: string; phone: string } | null;
  commission: DealCommission;
  contract: { id: string | null; status?: string; missing: string[]; filled: boolean; signed: boolean; ready: boolean };
}

export const useDeal = (id?: string) => useQuery({ queryKey: ['deal', id], queryFn: () => get<DealData>(`/opportunities/${id}`), enabled: !!id });

export function OpportunityModal({ o, onClose }: { o: Opportunity | null; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const act = useAct();
  const q = useDeal(o?.id);
  const noteText = useNoteText();
  const [offer, setOfferText] = useState(o?.offered_rent ? num(o.offered_rent) : '');
  const [note, setNote] = useState('');
  const [losing, setLosing] = useState(false);
  const [winning, setWinning] = useState(false);
  if (!o) return null;
  if (!q.data)
    return (
      <Modal open onClose={onClose} wide title={o.tenant_name}>
        <LoadingView />
      </Modal>
    );
  const live = q.data.opportunity;
  const a = q.data.apartment;
  const tenant = { name: live.tenant_name, phone: live.tenant_phone };
  const visit = live.visit_id ? { id: live.visit_id, date: live.visit_date, slot: live.visit_slot } : null;
  const setStage = (stage: Stage) =>
    stage === 'Won' && !live.commission_proof
      ? setWinning(true)
      : act.mutate(() => patch(`/opportunities/${live.id}`, { stage }), {
          onSuccess: () => live.commission_proof && stage !== 'Won' && toast(t('Moved to {s}. The commission proof was removed; it is asked again when the deal closes.', { s: t(stage) })),
        });
  const reschedule = (date: string, slot: string) => act.mutate(() => patch(`/visits/${visit!.id}`, { date, slot }));
  return (
    <Modal open onClose={onClose} wide title={tenant.name}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3 rounded-input bg-surface-alt p-3">
          <Avatar name={tenant.name} size={40} />
          <div className="min-w-0 flex-1">
            <div className="text-body font-semibold">{tenant.name}</div>
            <div className="truncate text-small text-muted">
              {aptTitle(t, a)} · {t(a.area_short)}
            </div>
          </div>
          <a href={`tel:${tenant.phone}`} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-button border border-border bg-card px-3 text-small font-semibold text-accent">
            <Phone className="h-4 w-4" aria-hidden />
            <span className="ltr">{tenant.phone}</span>
          </a>
        </div>

        <div>
          <p className="mb-2 text-small font-semibold text-label">{t('Stage')}</p>
          {live.stage === 'Lost' ? (
            <div className="flex flex-wrap items-center gap-3 rounded-input bg-surface-alt p-3">
              <Pill>{t('Lost')}</Pill>
              <span className="min-w-0 flex-1 text-small text-muted">{live.lost_reason}</span>
              <Button size="sm" variant="secondary" onClick={() => setStage('Negotiating')}>
                {t('Reopen')}
              </Button>
            </div>
          ) : (
            <ChipGroup options={BOARD_STAGES} value={[live.stage]} onChange={(x) => x[0] && setStage(x[0] as Stage)} label={t('Stage')} />
          )}
          {live.commission_proof && (
            <div className="mt-3">
              <CommissionProofNote p={live.commission_proof} />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="sm:flex-1">
            <ContractButton o={live} block />
          </div>
          {live.stage !== 'Lost' && (
            <Button variant="danger" icon={XCircle} onClick={() => setLosing(true)} className="sm:flex-1">
              {t('Mark as lost')}
            </Button>
          )}
        </div>

        {visit && (
          <div>
            <p className="mb-2 text-small font-semibold text-label">{t('Visit')}</p>
            <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
              <Input type="date" ltr value={visit.date} onChange={(e) => e.target.value && reschedule(e.target.value, visit.slot)} aria-label={t('Day')} />
              <ChipGroup options={SLOTS} value={[visit.slot]} onChange={(x) => reschedule(visit.date, x[0])} label={t('Time')} />
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = digitsOnly(offer) ? Number(digitsOnly(offer)) : null;
            act.mutate(() => patch(`/opportunities/${live.id}`, n ? { offered_rent: n } : { clear_offer: true }), { onSuccess: () => toast(t('Offer saved')) });
          }}
        >
          <Field label={t('Tenant offer per month')} hint={t('Asking {x}', { x: perMonth(lang, a.rent ?? 0) })}>
            {(id, d) => (
              <div className="flex gap-2">
                <Input id={id} aria-describedby={d} className="flex-1" inputMode="numeric" ltr prefix="EGP" value={offer} placeholder={num(a.rent ?? 0)} onChange={(e) => setOfferText(digitsOnly(e.target.value) ? num(Number(digitsOnly(e.target.value))) : '')} />
                <Button type="submit" variant="secondary">
                  {t('Save')}
                </Button>
              </div>
            )}
          </Field>
        </form>

        <div>
          <p className="mb-2 text-small font-semibold text-label">{t('Notes')}</p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.trim()) return;
              act.mutate(() => post(`/opportunities/${live.id}/notes`, { text: note.trim() }), { onSuccess: () => setNote('') });
            }}
          >
            <Textarea rows={1} className="flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('What happened: a call, the visit, what they asked for')} aria-label={t('New note')} />
            <Button type="submit" variant="secondary" icon={MessageSquarePlus} aria-label={t('Add note')} />
          </form>
          <ol className="mt-3 max-h-56 space-y-2.5 overflow-y-auto border-s-2 border-line ps-4">
            {[...live.notes].reverse().map((n, i) => (
              <li key={i}>
                <div className="text-tiny text-muted">{dateLabel(lang, n.at)}</div>
                <div className="text-body">{noteText(n.text)}</div>
              </li>
            ))}
          </ol>
        </div>

        <Link to={`/broker/opportunities/${live.id}`} className="inline-flex items-center gap-1.5 text-small font-semibold text-accent hover:underline">
          <ExternalLink className="h-4 w-4" aria-hidden />
          {t('Open full page')}
        </Link>
      </div>
      <LostDialog o={losing ? live : null} onClose={() => setLosing(false)} />
      {winning && <WinDealModal o={live} onClose={() => setWinning(false)} />}
    </Modal>
  );
}

/** Drag-and-drop board. With `apartmentId` it shows one apartment's deals and its new visit requests. */
/** With `readOnly` (the owner's view) cards can't be moved or opened, names are masked and broker notes stay hidden. */
export function OpportunityBoard({ board, lostTo, readOnly }: { board: Board; lostTo?: string; readOnly?: boolean }) {
  const { t, lang } = useT();
  const toast = useToast();
  const act = useAct();
  const noteText = useNoteText();
  // Cards dropped on a column stay there while the server catches up.
  const [moving, setMoving] = useState<Record<string, Stage>>({});
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const pending = useRef<{ key: Drag; x0: number; y0: number; el: HTMLElement; open: () => void } | null>(null);
  const moved = useRef(false);
  const drag = ghost?.key ?? null;
  const [open, setOpen] = useState<Opportunity | null>(null);
  const [taking, setTaking] = useState<Visit | null>(null);
  const [winning, setWinning] = useState<Opportunity | null>(null);

  const opps = board.opportunities.map((o) => (moving[o.id] ? { ...o, stage: moving[o.id] } : o));
  const requests = board.requests.filter((r) => !moving[r.visit.id]);
  const settle = (id: string) =>
    setMoving((m) => {
      const rest = { ...m };
      delete rest[id];
      return rest;
    });

  const drop = (drag: Drag, stage: Stage) => {
    if (drag.kind === 'opp') {
      const o = opps.find((x) => x.id === drag.id);
      if (o && stage === 'Won' && o.stage !== 'Won' && !o.commission_proof) return setWinning(o);
      if (o && o.stage !== stage) {
        setMoving((m) => ({ ...m, [o.id]: stage }));
        act.mutate(() => patch(`/opportunities/${o.id}`, { stage }), {
          onSuccess: () => toast(o.commission_proof ? t('Moved to {s}. The commission proof was removed; it is asked again when the deal closes.', { s: t(stage) }) : t('Moved to {s}', { s: t(stage) })),
          onSettled: () => settle(o.id),
        });
      }
    } else {
      // A request can't jump straight to Won: it opens as Negotiating, then the commission proof closes it.
      const to = stage === 'Won' ? 'Negotiating' : stage;
      setMoving((m) => ({ ...m, [drag.id]: to }));
      act.mutate(async () => {
        const o = await post<Opportunity>(`/visits/${drag.id}/take-over`, { stage: to });
        if (stage === 'Won') setWinning(o);
      }, { onSuccess: () => toast(t('Visit confirmed and opportunity opened')), onSettled: () => settle(drag.id) });
    }
  };

  // Drag with the mouse or a pen: press, move a few pixels, release over a column.
  // On touch screens a tap opens the card, where the stage can be changed.
  const down = (e: ReactPointerEvent<HTMLLIElement>, key: Drag, open: () => void) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    pending.current = { key, x0: e.clientX, y0: e.clientY, el: e.currentTarget, open };
    moved.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLLIElement>) => {
    const p = pending.current;
    if (!p) return;
    if (!ghost && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6) return;
    moved.current = true;
    if (ghost) setGhost({ ...ghost, x: e.clientX, y: e.clientY });
    else {
      const r = p.el.getBoundingClientRect();
      setGhost({ key: p.key, x: e.clientX, y: e.clientY, dx: p.x0 - r.left, dy: p.y0 - r.top, w: r.width, html: p.el.innerHTML });
    }
    setOver(stageAt(e.clientX, e.clientY));
  };
  const up = (e: ReactPointerEvent<HTMLLIElement>) => {
    const p = pending.current;
    pending.current = null;
    if (p && ghost) {
      const s = stageAt(e.clientX, e.clientY);
      if (s) drop(p.key, s);
    } else if (p) {
      moved.current = true; // the click that follows is handled here
      p.open();
    }
    setGhost(null);
    setOver(null);
    setTimeout(() => (moved.current = false), 0);
  };

  const card = (key: Drag, body: React.ReactNode, onClick: () => void) =>
    readOnly ? (
      <li key={key.id} className="rounded-tile bg-card p-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
        {body}
      </li>
    ) : (
    <li
      key={key.id}
      onPointerDown={(e) => down(e, key, onClick)}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        pending.current = null;
        setGhost(null);
        setOver(null);
      }}
      className={cx('group cursor-grab select-none rounded-tile bg-card shadow-[0_1px_2px_rgba(0,0,0,0.06)] active:cursor-grabbing', drag?.id === key.id && 'opacity-40')}
    >
      <button
        type="button"
        onClick={() => {
          if (moved.current) {
            moved.current = false;
            return;
          }
          onClick();
        }}
        className="block w-full p-3 text-start hover:bg-surface-alt/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent rounded-tile">
        {body}
      </button>
    </li>
    );

  // The server already masks names on the owner's board.
  const tenantRow = (name: string) => {
    return (
      <div className="flex items-center gap-2">
        <Avatar name={name} size={28} />
        <span className="min-w-0 flex-1 truncate text-body font-semibold">{readOnly ? <span className="ltr">{name}</span> : name}</span>
        {!readOnly && <GripVertical className="h-4 w-4 shrink-0 text-hint opacity-0 group-hover:opacity-100" aria-hidden />}
      </div>
    );
  };

  const lost = opps.filter((o) => o.stage === 'Lost').length;
  return (
    <>
      {lostTo && (
      <div className="mb-3 flex justify-end">
        <Link to={lostTo} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-small font-semibold text-ink hover:bg-surface-alt">
          <Archive className="h-4 w-4 text-muted" aria-hidden />
          {t('Lost deals')}
          <span className="rounded-full bg-bg px-1.5 text-tiny font-bold text-muted">{lost}</span>
        </Link>
      </div>
      )}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {(
          <section className="min-w-[220px] flex-1 rounded-card border-2 border-dashed border-warning/30 bg-warning-bg/40 p-3" aria-label={t('New requests')}>
            <div className="mb-3 flex items-center gap-2 px-1">
              <span className="h-2.5 w-2.5 rounded-full bg-warning" />
              <h3 className="flex-1 text-body font-semibold">{t('New requests')}</h3>
              <span className="text-small text-muted">{requests.length}</span>
            </div>
            <ul className="space-y-2">
              {requests.map(({ visit: v, tenant_name }) =>
                card(
                  { kind: 'visit', id: v.id },
                  <>
                    {tenantRow(tenant_name)}
                    <p className="mt-1.5 flex items-center gap-1 text-small text-muted">
                      <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                      {dateLabel(lang, v.date)} · {t(v.slot)}
                    </p>
                    {!readOnly && v.note && <p className="mt-1 line-clamp-2 text-small italic text-muted">“{v.note}”</p>}
                    {!readOnly && (
                      <span className="mt-2 inline-flex items-center gap-1 text-small font-semibold text-accent">
                        <Handshake className="h-3.5 w-3.5" aria-hidden />
                        {t('Take over')}
                      </span>
                    )}
                  </>,
                  () => setTaking(v),
                ),
              )}
              {requests.length === 0 && <li className="px-1 py-4 text-center text-small text-muted">{t('No new requests')}</li>}
            </ul>
          </section>
        )}

        {BOARD_STAGES.map((s) => {
          const col = opps.filter((o) => o.stage === s);
          const hot = over === s && !!drag;
          return (
            <section key={s} aria-label={t(s)} data-stage={s} className={cx('min-w-[220px] flex-1 rounded-card p-3 transition-colors', hot ? 'bg-accent-soft ring-2 ring-accent' : 'bg-surface-alt')}>
              <div className="mb-3 flex items-center gap-2 px-1">
                <span className={cx('h-2.5 w-2.5 rounded-full', DOT[STAGE_TONE[s]])} />
                <h3 className="flex-1 text-body font-semibold">{t(s)}</h3>
                <span className="text-small text-muted">{col.length}</span>
              </div>
              <ul className="min-h-[64px] space-y-2">
                {col.map((o) => {
                  const visit = o.visit_date ? { date: o.visit_date, slot: o.visit_slot } : null;
                  const last = o.notes[o.notes.length - 1];
                  return card(
                    { kind: 'opp', id: o.id },
                    <>
                      {tenantRow(o.tenant_name)}
                      {visit && (
                        <p className="mt-1.5 flex items-center gap-1 text-small text-muted">
                          <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                          {dateLabel(lang, visit.date)} · {t(visit.slot)}
                        </p>
                      )}
                      {o.offered_rent && <p className="mt-1 text-small font-semibold text-accent-deep">{t('Offer {x}', { x: money(lang, o.offered_rent) })}</p>}
                      {(() => {
                        const c = o.contract && o.contract.status !== 'ended' ? o.contract : null;
                        return c ? (
                          <Pill tone={c.status === 'active' ? 'success' : 'warn'} icon={FileSignature} className="mt-1.5">
                            {t(c.status === 'active' ? 'Contract signed' : 'Contract draft')}
                          </Pill>
                        ) : null;
                      })()}
                      {!readOnly && last && !last.text.startsWith('Stage: ') && (
                        <p className="mt-1.5 flex gap-1 text-small text-muted">
                          <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span className="line-clamp-2">{noteText(last.text)}</span>
                        </p>
                      )}
                    </>,
                    () => setOpen(o),
                  );
                })}
                {col.length === 0 && <li className={cx('rounded-tile border-2 border-dashed px-2 py-4 text-center text-small', hot ? 'border-accent text-accent' : 'border-track text-muted')}>{readOnly ? '—' : t('Drop here')}</li>}
              </ul>
            </section>
          );
        })}
      </div>
      {ghost && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[70] rotate-2 rounded-tile bg-card shadow-2xl ring-2 ring-accent"
          style={{ left: ghost.x - ghost.dx, top: ghost.y - ghost.dy, width: ghost.w }}
          dangerouslySetInnerHTML={{ __html: ghost.html }}
        />
      )}
      {!readOnly && <p className="mt-1 text-small text-muted">{t('Drag a card to another column to move it. Click a card to open and edit it.')}</p>}
      <OpportunityModal key={open?.id} o={open} onClose={() => setOpen(null)} />
      <TakeOverModal key={taking?.id} v={taking} onClose={() => setTaking(null)} stay />
      {winning && <WinDealModal key={winning.id} o={winning} onClose={() => setWinning(null)} />}
    </>
  );
}

export { StagePill };

/** Lost deals for the broker (one apartment or all), with the reason and a way back to the board. */
export function LostDeals({ board, apartment: a }: { board: Board; apartment: Apartment }) {
  const { t, lang } = useT();
  const act = useAct();
  const [open, setOpen] = useState<Opportunity | null>(null);
  const list = board.opportunities
    .filter((o) => o.stage === 'Lost')
    .sort((a, b) => (b.lost_at ?? '').localeCompare(a.lost_at ?? ''));
  if (list.length === 0) return <p className="rounded-card bg-card p-6 text-center text-body text-muted">{t('No lost deals.')}</p>;
  return (
    <>
      <ul className="space-y-2">
        {list.map((o) => {
          const tenant = { name: o.tenant_name };
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-card bg-card p-4">
              <Avatar name={tenant.name} size={40} />
              <button type="button" onClick={() => setOpen(o)} className="min-w-0 flex-1 text-start">
                <span className="block text-body font-semibold hover:underline">{tenant.name}</span>
                <span className="block truncate text-small text-muted">
                  {aptTitle(t, a)} · {t(a.area_short)}
                  {o.lost_at ? ` · ${t('Lost {d}', { d: dateLabel(lang, o.lost_at) })}` : ''}
                </span>
                {o.lost_reason && <span className="mt-1 block text-small text-ink">“{o.lost_reason}”</span>}
              </button>
              <Button size="sm" variant="secondary" onClick={() => act.mutate(() => patch(`/opportunities/${o.id}`, { stage: 'Negotiating' }))}>
                {t('Reopen')}
              </Button>
            </li>
          );
        })}
      </ul>
      <OpportunityModal key={open?.id} o={open} onClose={() => setOpen(null)} />
    </>
  );
}
