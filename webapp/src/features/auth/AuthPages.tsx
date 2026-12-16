// Sign in like Shattab: enter your email, get a 4-digit code by email, and verify it.
// A known email opens the account; a new one goes on to name and mobile number.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Briefcase, ClipboardPaste, FlaskConical, Home, ShieldCheck, UserSearch } from 'lucide-react';
import { useT } from '@/i18n';
import { useConfig } from '@/api/hooks';
import { cx } from '@/lib/cx';
import { digitsOnly, englishDigits } from '@/lib/format';
import { Button, CheckRow, Field, FieldError, FieldLabel, InfoNote, Input, useToast } from '@/components/ui';
import { PageHeader } from '@/layouts/PageHeader';
import { HOME } from '@/layouts/PublicShell';
import { ApiError, post, type Session, type VerifyResult } from '@/api/client';
import { useSession } from '@/api/session';
import type { Role } from '@/api/types';

const CODE_LENGTH = 4;
const PENDING = 'shaqah.registration';

interface Pending {
  email: string;
  token: string; // registration token from /auth/verify (valid 30 minutes)
  role?: Role;
  next?: string | null;
}

const savePending = (p: Pending) => sessionStorage.setItem(PENDING, JSON.stringify(p));
const loadPending = (): Pending | null => {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING) ?? 'null');
  } catch {
    return null;
  }
};
const clearPending = () => sessionStorage.removeItem(PENDING);

/** The 4-digit code inside pasted text ("Your code is 4829"), or the digits typed so far. */
function extractCode(s: string) {
  const t = englishDigits(s);
  const alone = t.match(/(?<!\d)\d{4}(?!\d)/);
  return alone ? alone[0] : t.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

/** "sara@example.com" → "s***@example.com" */
const maskEmail = (e: string) => e.replace(/^(.)[^@]*/, '$1••••');

/** Shattab's sign-in layout: a page header with a back arrow, then one white card. */
function AuthFrame({ title, sub, back = '/', children, below }: { title: string; sub: ReactNode; back?: string; children: ReactNode; below?: ReactNode }) {
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-bg">
      <div className="mx-auto max-w-form px-4 py-5 md:py-12">
        <PageHeader back={back} title={title} sub={sub} />
        <div className="rounded-card bg-card p-5">{children}</div>
        {below}
      </div>
    </main>
  );
}

const ROLE_ICON = { owner: Home, tenant: UserSearch, broker: Briefcase, admin: ShieldCheck } as const;
const ROLE_LABEL = { owner: 'Owner', tenant: 'Tenant', broker: 'Property manager', admin: 'Admin' } as const;
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

// Demo accounts (seeded by the API when SEED_DEMO_DATA=true).
const DEMO: { email: string; name: string; role: Role }[] = [
  { email: 'mohamedtemraz92@gmail.com', name: 'Mohammad', role: 'owner' },
  { email: 'sara@example.com', name: 'Sara', role: 'tenant' },
  { email: 'karim@example.com', name: 'Karim', role: 'broker' },
  { email: 'admin@example.com', name: 'Admin', role: 'admin' },
];

export function LoginPage() {
  const cfg = useConfig();
  const { t } = useT();
  const nav = useNavigate();
  const toast = useToast();
  const { signIn } = useSession();
  const [params] = useSearchParams();
  const next = params.get('next');
  const role = (['owner', 'tenant', 'broker'].includes(params.get('role') ?? '') ? params.get('role') : undefined) as Role | undefined;
  const [email, setEmail] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  const send = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setEmailErr(t('Enter a valid email'));
    setEmailErr('');
    setSending(true);
    try {
      const res = await post<{ sent: boolean; dev_code?: string }>('/auth/request-code', { email: e });
      setDevCode(res.dev_code ?? null);
      setSentTo(e);
      setCode('');
      setCodeErr('');
      setSeconds(42);
      toast(t('Code sent to {email}', { email: e }));
      setTimeout(() => codeInput.current?.focus(), 50);
    } catch (err) {
      setEmailErr(t(errText(err)));
    } finally {
      setSending(false);
    }
  };

  const verify = async (value = code) => {
    if (!sentTo) return;
    if (value.length !== CODE_LENGTH) return setCodeErr(t('Enter the 4-digit code'));
    setVerifying(true);
    try {
      const res = await post<VerifyResult>('/auth/verify', { email: sentTo, code: value });
      if ('needs_registration' in res) {
        savePending({ email: res.email, token: res.registration_token, role, next });
        nav('/register', { replace: true });
        return;
      }
      signIn(res.token, res.user);
      toast(t('Welcome back, {name}!', { name: res.user.name.split(' ')[0] }));
      nav(next ?? HOME[res.user.role], { replace: true });
    } catch (err) {
      setCodeErr(t(errText(err)));
      setCode('');
      codeInput.current?.focus();
    } finally {
      setVerifying(false);
    }
  };

  const paste = async () => {
    try {
      const found = extractCode(await navigator.clipboard.readText());
      if (found.length !== CODE_LENGTH) return toast(t('No code found. Copy the 4-digit code from the email first.'), 'error');
      setCode(found);
      void verify(found);
    } catch {
      codeInput.current?.focus();
      toast(t("Couldn't read the copied code. Tap the boxes and paste it there."), 'error');
    }
  };

  /** Demo accounts: ask for a code and use the one the dev server returns. */
  const demoSignIn = async (email: string) => {
    try {
      const { dev_code } = await post<{ dev_code?: string }>('/auth/request-code', { email });
      if (!dev_code) return toast(t('Demo sign-in works only on the test server'), 'error');
      const res = await post<Session>('/auth/verify', { email, code: dev_code });
      signIn(res.token, res.user);
      nav(next ?? HOME[res.user.role], { replace: true });
    } catch (err) {
      toast(t(errText(err)), 'error');
    }
  };

  return (
    <AuthFrame
      title={t(role === 'owner' ? 'List your apartment' : "What's your email?")}
      sub={t("We'll email you a one-time code. No password.")}
      below={
        !role &&
        cfg.data?.dev_mode && (
          <div className="mt-6">
            <p className="mb-2 text-small font-semibold text-muted">{t('Demo accounts')}</p>
            <div className="flex flex-wrap gap-2">
              {DEMO.map((u) => {
                const Icon = ROLE_ICON[u.role];
                return (
                  <button
                    key={u.email}
                    type="button"
                    onClick={() => void demoSignIn(u.email)}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-small hover:bg-surface-alt"
                  >
                    <Icon className="h-4 w-4 text-accent" aria-hidden />
                    <span className="font-semibold">{u.name}</span>
                    <span className="text-muted">· {t(ROLE_LABEL[u.role])}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        noValidate
        className="space-y-4"
      >
        <Field label={t('Email address')} error={emailErr}>
          {(id, d) => (
            <Input
              id={id}
              aria-describedby={d}
              type="email"
              ltr
              autoComplete="email"
              inputMode="email"
              placeholder="name@example.com"
              invalid={!!emailErr}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (sentTo) setSentTo(null); // a new email needs a new code
              }}
            />
          )}
        </Field>
        {!sentTo && (
          <Button type="submit" block loading={sending}>
            {t('Send code')}
          </Button>
        )}
      </form>

      {sentTo && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
          className="mt-5 space-y-4 border-t border-line pt-5"
        >
          <CodeBoxes
            inputRef={codeInput}
            value={code}
            onChange={(v) => {
              setCode(v);
              setCodeErr('');
            }}
            onComplete={(v) => void verify(v)}
            invalid={!!codeErr}
            label={t('Enter the 4-digit code sent to {email}', { email: maskEmail(sentTo) })}
          />
          <FieldError>{codeErr}</FieldError>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-small text-muted">
              {t("Didn't get it? ")}
              <button type="button" disabled={seconds > 0 || sending} onClick={() => void send()} className="font-semibold text-ink disabled:text-label">
                {seconds > 0 ? t('Resend in 0:{s}', { s: String(seconds).padStart(2, '0') }) : t('Resend code')}
              </button>
            </p>
            <Button variant="text" size="sm" icon={ClipboardPaste} onClick={paste}>
              {t('Paste code')}
            </Button>
          </div>
          {devCode && <InfoNote icon={FlaskConical}>{t('Test server: your code is {code}. It was also emailed to the test inbox.', { code: devCode })}</InfoNote>}
          <Button type="submit" block loading={verifying}>
            {t('Continue')}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}

/** Four boxes over one real input, so typing, deleting, pasting and one-time-code autofill all work. */
function CodeBoxes({ value, onChange, onComplete, label, inputRef, invalid }: { value: string; onChange: (v: string) => void; onComplete: (v: string) => void; label: string; inputRef: RefObject<HTMLInputElement>; invalid?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <div>
      <label htmlFor="otp" className="mb-2 block text-small font-semibold text-label">
        {label}
      </label>
      <div className="relative" dir="ltr">
        <input
          id="otp"
          ref={inputRef}
          value={value}
          inputMode="numeric"
          autoComplete="one-time-code"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const v = extractCode(e.target.value);
            onChange(v);
            if (v.length === CODE_LENGTH) onComplete(v);
          }}
          className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
        />
        <div className="grid grid-cols-4 gap-2.5" aria-hidden>
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <div
              key={i}
              className={cx(
                'flex h-16 items-center justify-center rounded-input border bg-card text-[24px] font-semibold text-ink',
                invalid ? 'border-danger' : focused && i === Math.min(value.length, CODE_LENGTH - 1) ? 'border-2 border-accent' : 'border-border',
              )}
            >
              {value[i] ?? ''}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const ROLES: { role: Role; title: string; sub: string }[] = [
  { role: 'owner', title: 'I own apartments', sub: 'List them and manage rent and contracts' },
  { role: 'tenant', title: 'I am looking for an apartment', sub: 'Browse, save and request visits' },
  { role: 'broker', title: 'I am a property manager', sub: 'Handle visits and deals on assigned apartments' },
];

/** Name and mobile for a verified new email (Shattab's RegisterScreen). */
export function RegisterPage() {
  const { t } = useT();
  const nav = useNavigate();
  const toast = useToast();
  const { signIn } = useSession();
  const pending = loadPending();
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<Role | undefined>(pending?.role);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [accept, setAccept] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (!pending) return <Navigate to="/login" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const mobile = digitsOnly(phone).replace(/^0/, '');
    if (!role) errs.role = t('Please choose an account type');
    if (name.trim().split(/\s+/).length < 2) errs.name = t('Write your first and last name');
    if (!/^1[0125]\d{8}$/.test(mobile)) errs.phone = t('Please add a valid mobile number');
    if (!accept) errs.accept = t('Please accept the terms of service and privacy policy');
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const s = await post<Session>('/auth/register', { registration_token: pending.token, name: name.trim(), phone: mobile, role, accept_terms: true });
      clearPending();
      signIn(s.token, s.user);
      toast(t('Welcome to Shaqah, {name}!', { name: s.user.name.split(' ')[0] }));
      nav(pending.next ?? (s.user.role === 'owner' ? '/owner/apartments/new' : HOME[s.user.role]), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearPending();
        toast(t(err.message), 'error');
        nav('/login', { replace: true });
        return;
      }
      toast(t(errText(err)), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title={t('Create your account')} sub={<span className="ltr">{pending.email}</span>} back="/login">
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
        {!pending.role && (
          <div>
            <FieldLabel>{t('I am')}</FieldLabel>
            <div role="radiogroup" aria-label={t('Account type')} className="space-y-2">
              {ROLES.map((r) => {
                const Icon = ROLE_ICON[r.role];
                const on = role === r.role;
                return (
                  <button
                    key={r.role}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setRole(r.role)}
                    className={cx('flex w-full items-center gap-3 rounded-input border-2 p-3 text-start', on ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-alt')}
                  >
                    <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', on ? 'bg-accent text-white' : 'bg-surface-alt text-ink')}>
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <span>
                      <span className="block text-body font-semibold text-ink">{t(r.title)}</span>
                      <span className="block text-small text-muted">{t(r.sub)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <FieldError>{errors.role}</FieldError>
          </div>
        )}
        <Field label={t('Full name')} error={errors.name}>
          {(id, d) => <Input id={id} aria-describedby={d} autoComplete="name" placeholder={t('e.g. Ahmed Hassan')} invalid={!!errors.name} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t('Mobile number')} error={errors.phone}>
          {(id, d) => (
            <Input
              id={id}
              aria-describedby={d}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              prefix="+20"
              placeholder="10 1234 5678"
              ltr
              invalid={!!errors.phone}
              value={phone}
              onChange={(e) => setPhone(digitsOnly(e.target.value).slice(0, 11))}
            />
          )}
        </Field>
        <InfoNote>{t(role === 'broker' ? 'Property managers are reviewed by Shaqah before apartments are assigned to them.' : 'Your number is only shared with the Shaqah team handling your apartment.')}</InfoNote>
        <div>
          <CheckRow
            checked={accept}
            onChange={setAccept}
            label={
              <>
                {t('I agree to the')}{' '}
                <a href="/terms" target="_blank" rel="noreferrer" className="font-semibold text-accent underline" onClick={(e) => e.stopPropagation()}>
                  {t('Terms of service')}
                </a>{' '}
                {t('and')}{' '}
                <a href="/privacy" target="_blank" rel="noreferrer" className="font-semibold text-accent underline" onClick={(e) => e.stopPropagation()}>
                  {t('Privacy policy')}
                </a>
              </>
            }
          />
          <FieldError>{errors.accept}</FieldError>
        </div>
        <Button type="submit" block loading={busy}>
          {t('Create account')}
        </Button>
      </form>
    </AuthFrame>
  );
}
