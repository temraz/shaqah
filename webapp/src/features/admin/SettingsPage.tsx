// Admin settings: the commission Shaqah takes from owners and tenants, which actions send an email to whom,
// and the log of emails sent.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Percent, Save, Send } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { money } from '@/lib/format';
import { Button, Card, Field, InfoNote, Input, LoadingView, Pill, useToast } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { get, post, put } from '@/api/client';
import { useErrorToast } from '@/api/hooks';
import { LoadMore, useInfiniteList } from '@/api/infinite';
import type { Settings } from '@/api/types';

const ROLES = ['owner', 'tenant', 'broker', 'admin'] as const;
const ROLE_LABEL = { owner: 'Owner', tenant: 'Tenant', broker: 'Property manager', admin: 'Admin' } as const;

interface Rule {
  event: string;
  label: string;
  label_ar: string;
  group: string;
  roles: Partial<Record<(typeof ROLES)[number], { enabled: boolean; example: string; example_ar: string }>>;
}

interface LogRow {
  event: string;
  to: string;
  subject: string;
  status: string;
  error: string;
  at: string;
}

export function SettingsPage() {
  const st = useQuery({ queryKey: ['admin-settings'], queryFn: () => get<Settings>('/admin/settings') });
  const { t } = useT();
  return (
    <>
      <PageHeader title={t('Settings')} sub={t('Commission rates and email notifications.')} />
      {st.data ? <Commission st={st.data} /> : <LoadingView />}
      <EmailRules />
      <EmailLog />
    </>
  );
}

function Commission({ st }: { st: Settings }) {
  const { t, lang } = useT();
  const toast = useToast();
  const qc = useQueryClient();
  const onError = useErrorToast();
  const [owner, setOwner] = useState(String(st.owner_commission_pct));
  const [tenant, setTenant] = useState(String(st.tenant_commission_pct));
  const [err, setErr] = useState('');
  const sample = 20000;
  const pct = (v: string) => Number(v.replace(',', '.'));
  const m = useMutation({
    mutationFn: (s: Settings) => put<Settings>('/admin/settings', s),
    onSuccess: () => {
      void qc.invalidateQueries();
      toast(t('Settings saved. New contracts use these rates.'));
    },
    onError,
  });

  const save = () => {
    const o = pct(owner);
    const tn = pct(tenant);
    if ([o, tn].some((x) => Number.isNaN(x) || x < 0 || x > 20)) return setErr(t('Commission must be between 0% and 20%'));
    setErr('');
    m.mutate({ owner_commission_pct: o, tenant_commission_pct: tn });
  };

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <Percent className="h-5 w-5 text-accent" aria-hidden />
        <h2 className="text-h2">{t('Commission')}</h2>
      </div>
      <p className="mt-1 text-small text-muted">{t('A percentage of a full year’s rent, taken once when the contract is signed. New rates apply only to apartments listed after you save; existing apartments keep the rates they were listed with.')}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={t('From the owner')} hint={t('e.g. on {x} a month: {y}', { x: money(lang, sample), y: money(lang, Math.round((sample * 12 * (pct(owner) || 0)) / 100)) })}>
          {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" ltr suffix="%" value={owner} onChange={(e) => setOwner(e.target.value)} />}
        </Field>
        <Field label={t('From the tenant')} hint={t('e.g. on {x} a month: {y}', { x: money(lang, sample), y: money(lang, Math.round((sample * 12 * (pct(tenant) || 0)) / 100)) })}>
          {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" ltr suffix="%" value={tenant} onChange={(e) => setTenant(e.target.value)} />}
        </Field>
      </div>
      {err && <p className="mt-2 text-small text-danger">{err}</p>}
      <InfoNote className="mt-4">{t('The tenant rate shows in “What you pay to move in” on every apartment. Signed contracts keep the rates they were signed with.')}</InfoNote>
      <Button className="mt-4" icon={Save} onClick={save} loading={m.isPending}>
        {t('Save')}
      </Button>
    </Card>
  );
}

function EmailRules() {
  const { t, ar } = useT();
  const toast = useToast();
  const qc = useQueryClient();
  const onError = useErrorToast();
  const q = useQuery({ queryKey: ['email-rules'], queryFn: () => get<Rule[]>('/admin/email-rules') });
  const toggle = useMutation({
    mutationFn: (x: { event: string; role: string; enabled: boolean }) => put<Rule[]>('/admin/email-rules', [x]),
    onSuccess: (rules) => qc.setQueryData(['email-rules'], rules),
    onError,
  });
  const test = useMutation({
    mutationFn: (event: string) => post<{ sent_to: string }>('/admin/email-test', { event }),
    onSuccess: (r) => {
      toast(t('Sample email sent to {to}', { to: r.sent_to }));
      void qc.invalidateQueries({ queryKey: ['email-log'] });
    },
    onError,
  });
  const rules = q.data ?? [];
  const groups = [...new Set(rules.map((e) => e.group))];

  return (
    <Card className="mt-6 p-5">
      <div className="flex items-center gap-2">
        <Mail className="h-5 w-5 text-accent" aria-hidden />
        <h2 className="text-h2">{t('Email notifications')}</h2>
      </div>
      <p className="mt-1 text-small text-muted">{t('Every action creates an in-app notification. Choose which ones also send an email, and to whom.')}</p>
      {q.isLoading ? (
        <LoadingView />
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] text-body">
            <thead>
              <tr className="border-b border-line text-small text-muted">
                <th className="py-2 text-start font-semibold">{t('Action')}</th>
                {ROLES.map((r) => (
                  <th key={r} className="w-24 py-2 text-center font-semibold">
                    {t(ROLE_LABEL[r])}
                  </th>
                ))}
                <th className="w-12" />
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g}>
                <tr>
                  <td colSpan={6} className="pb-1 pt-4 text-small font-semibold text-accent">
                    {t(g)}
                  </td>
                </tr>
                {rules
                  .filter((e) => e.group === g)
                  .map((e) => (
                    <tr key={e.event} className="border-b border-line last:border-0">
                      <td className="py-2.5">{ar ? e.label_ar : e.label}</td>
                      {ROLES.map((r) => {
                        const rule = e.roles[r];
                        if (!rule) return <td key={r} className="text-center text-hint">—</td>;
                        const on = rule.enabled;
                        return (
                          <td key={r} className="text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={on}
                              aria-label={`${ar ? e.label_ar : e.label} · ${t(ROLE_LABEL[r])}`}
                              title={ar ? rule.example_ar : rule.example}
                              onClick={() => toggle.mutate({ event: e.event, role: r, enabled: !on })}
                              className={cx('relative inline-block h-6 w-10 rounded-full transition-colors', on ? 'bg-accent' : 'bg-track')}
                            >
                              <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'start-[18px]' : 'start-0.5')} />
                            </button>
                          </td>
                        );
                      })}
                      <td className="text-center">
                        <button
                          type="button"
                          onClick={() => test.mutate(e.event)}
                          disabled={test.isPending}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface-alt hover:text-accent"
                          aria-label={t('Send me a sample')}
                          title={t('Send me a sample')}
                        >
                          <Send className="h-4 w-4" aria-hidden />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </Card>
  );
}

function EmailLog() {
  const { t } = useT();
  const q = useInfiniteList<LogRow>(['email-log'], '/admin/email-log', { refetchInterval: 30_000 });
  const rows = q.items;
  return (
    <Card className="mt-6 p-5">
      <h2 className="text-h2">{t('Emails sent')}</h2>
      <p className="mt-1 text-small text-muted">{t('Newest first.')}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-body text-muted">{t('No emails yet.')}</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[620px] text-small">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="py-2 text-start font-semibold">{t('When')}</th>
                <th className="py-2 text-start font-semibold">{t('To')}</th>
                <th className="py-2 text-start font-semibold">{t('Subject')}</th>
                <th className="py-2 text-start font-semibold">{t('Status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td className="ltr whitespace-nowrap py-2 pe-3 text-muted">{r.at}</td>
                  <td className="ltr py-2 pe-3">{r.to}</td>
                  <td className="py-2 pe-3">{r.subject}</td>
                  <td className="py-2" title={r.error}>
                    <Pill tone={r.status === 'sent' ? 'success' : 'danger'}>{t(r.status === 'sent' ? 'Sent' : 'Failed')}</Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <LoadMore list={q} />
    </Card>
  );
}
