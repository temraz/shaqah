// The bell in the header: unread count and a panel listing the latest notifications (GET /me/notifications).
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import { AlertTriangle, Bell, CalendarCheck, CalendarClock, CheckCheck, FileSignature, Handshake, UserCheck, Wallet, type LucideIcon } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { dateLabel } from '@/lib/format';
import { Badge } from '@/components/ui';
import { post } from '@/api/client';
import type { Notification } from '@/api/types';

const ICON: Record<string, [LucideIcon, string]> = {
  contract_sent: [FileSignature, 'bg-warning-bg text-warning'],
  contract_approved: [Handshake, 'bg-success-bg text-success'],
  contract_ended: [FileSignature, 'bg-accent-soft text-accent'],
  rent_late: [AlertTriangle, 'bg-danger-bg text-danger'],
  payment_rejected: [AlertTriangle, 'bg-danger-bg text-danger'],
  rent_due: [Wallet, 'bg-warning-bg text-warning'],
  payment_claimed: [Wallet, 'bg-warning-bg text-warning'],
  payment_approved: [Wallet, 'bg-success-bg text-success'],
  payment_recorded: [Wallet, 'bg-success-bg text-success'],
  lease_ending: [CalendarClock, 'bg-warning-bg text-warning'],
  visit_requested: [CalendarCheck, 'bg-accent-soft text-accent'],
  visit_confirmed: [CalendarCheck, 'bg-success-bg text-success'],
  visit_cancelled: [CalendarCheck, 'bg-bg text-muted'],
  broker_assigned: [UserCheck, 'bg-accent-soft text-accent'],
  apartment_published: [UserCheck, 'bg-accent-soft text-accent'],
};

export function NotificationsBell() {
  const { t, lang, ar } = useT();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const q = useInfiniteList<Notification, { items: Notification[]; unread: number }>(['notifications'], '/me/notifications', { pick: (p) => p.items, refetchInterval: 30_000 });
  const read = useMutation({
    mutationFn: (ids: string[]) => post('/me/notifications/read', { ids }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const list = q.items;
  const unread = q.first?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('Notifications')} className="relative inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface-alt">
        <Bell className="h-5 w-5" aria-hidden />
        <Badge count={unread} className="absolute -end-0.5 -top-0.5" />
      </button>
      {open && (
        <div className="absolute end-0 top-12 z-40 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-card border border-line bg-card shadow-lg">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <h2 className="flex-1 text-title">{t('Notifications')}</h2>
            {(unread) > 0 && (
              <button type="button" onClick={() => read.mutate([])} className="inline-flex items-center gap-1 text-small font-semibold text-accent">
                <CheckCheck className="h-4 w-4" aria-hidden />
                {t('Mark all as read')}
              </button>
            )}
          </div>
          {list.length === 0 ? (
            <p className="px-4 py-8 text-center text-body text-muted">{t('No notifications yet.')}</p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
              {list.map((n) => {
                const [Icon, tone] = ICON[n.event] ?? [Bell, 'bg-accent-soft text-accent'];
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!n.read) read.mutate([n.id]);
                        setOpen(false);
                        if (n.link) nav(n.link);
                      }}
                      className={cx('flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-surface-alt', !n.read && 'bg-accent-soft/40')}
                    >
                      <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', tone)}>
                        <Icon className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cx('block text-body text-ink', !n.read && 'font-semibold')}>{ar && n.title_ar ? n.title_ar : n.title}</span>
                        {(ar ? n.body_ar : n.body) && <span className="block truncate text-small text-muted">{ar ? n.body_ar : n.body}</span>}
                        <span className="block text-tiny text-muted">{dateLabel(lang, n.at.slice(0, 10))}</span>
                      </span>
                      {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label={t('New')} />}
                    </button>
                  </li>
                );
              })}
              <li>
                <LoadMore list={q} className="flex justify-center py-3" />
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
