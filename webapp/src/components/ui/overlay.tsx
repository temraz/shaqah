// Modal (bottom sheet on phones, centred on wider screens), confirm dialog and toasts.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';
import { Button, IconButton } from './basics';
import { Field, Textarea } from './forms';

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const { t } = useT();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && panel.current) {
        // Keep keyboard focus inside the dialog.
        const f = panel.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => panel.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')?.focus(), 0);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-ink/50" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx('relative flex max-h-[92vh] w-full flex-col rounded-t-card bg-card sm:rounded-card', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
      >
        <div className="flex items-center gap-2 border-b border-line px-5 py-3">
          <h2 id={titleId} className="flex-1 text-title text-ink">
            {title}
          </h2>
          <IconButton icon={X} label={t('Close')} onClick={onClose} data-close />
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-3 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Asks before an action. With `note`, the person must (or may) write a reason that is passed to onConfirm.
 * onConfirm may return a promise; the dialog stays open and shows a spinner until it settles.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  body,
  confirmLabel = 'Confirm',
  danger,
  note,
  noteRequired,
  onConfirm,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  note?: string;
  noteRequired?: boolean;
  onConfirm: (note: string) => Promise<unknown> | void;
  children?: ReactNode;
}) {
  const { t } = useT();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (open) {
      setText('');
      setErr('');
    }
  }, [open]);
  const go = async () => {
    if (note && noteRequired && !text.trim()) {
      setErr(t('Please write a note'));
      return;
    }
    setBusy(true);
    try {
      await onConfirm(text.trim());
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? t(e.message) : t('Something went wrong'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(title)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('Cancel')}
          </Button>
          <Button variant={danger ? 'dark' : 'primary'} className={danger ? '!bg-danger hover:!bg-[#951f19]' : ''} onClick={go} loading={busy}>
            {t(confirmLabel)}
          </Button>
        </>
      }
    >
      {body && <div className="text-body text-muted">{body}</div>}
      {children}
      {note && (
        <div className="mt-4">
          <Field label={t(note)} error={err && note ? err : undefined}>
            {(id, d) => <Textarea id={id} aria-describedby={d} value={text} onChange={(e) => setText(e.target.value)} rows={3} />}
          </Field>
        </div>
      )}
      {err && !note && (
        <p role="alert" className="mt-3 text-small text-danger">
          {err}
        </p>
      )}
    </Modal>
  );
}

// ── Toasts (the app's snackbars) ──

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'error';
}
const ToastContext = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((l) => [...l.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {toasts.map((x) => (
          <div key={x.id} className="pointer-events-auto flex max-w-md items-center gap-2 rounded-input bg-ink px-4 py-3 text-body text-white shadow-lg">
            {x.tone === 'ok' ? <CheckCircle2 className="h-5 w-5 shrink-0 text-[#8fd19e]" aria-hidden /> : <XCircle className="h-5 w-5 shrink-0 text-[#f2a19b]" aria-hidden />}
            {x.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** `const toast = useToast(); toast(t('Saved'))` */
export const useToast = () => useContext(ToastContext);
