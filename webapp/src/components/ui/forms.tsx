// Form controls: inputs, chips, counters, switches, stepper and tabs (lib/widgets.dart).
import { Children, forwardRef, isValidElement, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactElement, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { Check, ChevronDown, Minus, Plus, Search } from 'lucide-react';
import { useT } from '@/i18n';
import { cx } from '@/lib/cx';

export function FieldLabel({ children, htmlFor, optional }: { children: ReactNode; htmlFor?: string; optional?: boolean }) {
  const { t } = useT();
  return (
    <label htmlFor={htmlFor} className="mb-2 block text-small font-semibold text-label">
      {children}
      {optional && <span className="ms-1 font-normal text-muted">({t('optional')})</span>}
    </label>
  );
}

export function FieldError({ children, id }: { children?: ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-small text-danger">
      {children}
    </p>
  );
}

/** Label + control + error, wired for screen readers. */
export function Field({ label, error, hint, children, optional, id }: { label?: ReactNode; error?: ReactNode; hint?: ReactNode; children: (id: string, describedBy?: string) => ReactNode; optional?: boolean; id?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const errId = error ? `${fid}-err` : undefined;
  return (
    <div>
      {label && (
        <FieldLabel htmlFor={fid} optional={optional}>
          {label}
        </FieldLabel>
      )}
      {children(fid, errId)}
      {hint && !error && <p className="mt-1.5 text-small text-muted">{hint}</p>}
      <FieldError id={errId}>{error}</FieldError>
    </div>
  );
}

const box = 'flex min-h-control w-full items-center gap-2 rounded-input border bg-card px-3.5 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  prefix?: string;
  suffix?: string;
  ltr?: boolean;
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ prefix, suffix, ltr, invalid, className, ...rest }, ref) {
  return (
    <div className={cx(box, invalid ? 'border-danger' : 'border-border', className)} dir={ltr ? 'ltr' : undefined}>
      {prefix && <span className="text-[16px] font-semibold text-muted">{prefix}</span>}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className="w-full min-w-0 flex-1 bg-transparent py-3.5 text-input font-medium text-ink outline-none placeholder:font-normal placeholder:text-hint"
        {...rest}
      />
      {suffix && <span className="text-[14px] font-semibold text-muted">{suffix}</span>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea(
  { invalid, className, rows = 4, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cx(
        'w-full rounded-input border bg-card px-3.5 py-3 text-input font-medium text-ink outline-none placeholder:font-normal placeholder:text-hint focus:border-accent focus:ring-1 focus:ring-accent',
        invalid ? 'border-danger' : 'border-border',
        className,
      )}
      {...rest}
    />
  );
});

interface SelectProps {
  id?: string;
  value: string | number;
  onChange: (e: { target: { value: string } }) => void;
  children: ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  /** Hide the outer border (for selects that sit inside another box). */
  bare?: boolean;
}

/** A dropdown with a search box on top of its list. Takes <option> children like a native select. */
export function Select({ id, value, onChange, children, disabled, invalid, className, bare, ...aria }: SelectProps) {
  const { t } = useT();
  const auto = useId();
  const listId = `${id ?? auto}-list`;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const options = Children.toArray(children)
    .filter(isValidElement)
    .map((o) => {
      const el = o as ReactElement<{ value?: string | number; children?: ReactNode }>;
      return { value: String(el.props.value ?? ''), label: Children.toArray(el.props.children).join('') };
    });
  const current = options.find((o) => o.value === String(value));
  const needle = englishDigitsLocal(q.trim().toLowerCase());
  const shown = needle ? options.filter((o) => englishDigitsLocal(o.label.toLowerCase()).includes(needle)) : options;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const pick = (v: string) => {
    onChange({ target: { value: v } });
    setOpen(false);
    setQ('');
  };
  const show = () => {
    if (disabled) return;
    setOpen(true);
    setQ('');
    setActive(Math.max(0, options.findIndex((o) => o.value === String(value))));
  };

  return (
    <div ref={box} className={cx('relative w-full', className)}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-invalid={invalid || undefined}
        {...aria}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            show();
          }
        }}
        className={cx(
          'flex min-h-control w-full items-center gap-2 rounded-input bg-card px-3.5 text-start text-input font-medium text-ink outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:bg-surface-alt disabled:text-muted',
          bare ? 'border-0 !bg-transparent px-0' : invalid ? 'border border-danger' : 'border border-border focus-visible:border-accent',
          className,
        )}
      >
        <span className="min-w-0 flex-1 truncate">{current?.label ?? ''}</span>
        <ChevronDown className={cx('h-5 w-5 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-50 mt-1 min-w-[220px] overflow-hidden rounded-input border border-line bg-card shadow-lg">
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((a) => Math.min(shown.length - 1, a + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (shown[active]) pick(shown[active].value);
                } else if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
              placeholder={t('Search')}
              aria-label={t('Search')}
              aria-controls={listId}
              className="h-11 w-full min-w-0 bg-transparent text-body text-ink outline-none placeholder:text-hint"
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
            {shown.map((o, i) => {
              const on = o.value === String(value);
              return (
                <li key={o.value} role="option" aria-selected={on}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o.value)}
                    className={cx('flex w-full items-center gap-2 px-3.5 py-2.5 text-start text-body', i === active ? 'bg-surface-alt' : '', on ? 'font-semibold text-accent-deep' : 'text-ink')}
                  >
                    <span className="flex-1">{o.label}</span>
                    {on && <Check className="h-4 w-4 text-accent" aria-hidden />}
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="px-3.5 py-3 text-small text-muted">{t('No matches')}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

const englishDigitsLocal = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));

/** Pill-shaped choice chips (SelectChips). Values are English keys; labels are translated. */
export function ChipGroup({
  options,
  value,
  onChange,
  multi,
  max,
  label,
  scroll,
  labelFor,
}: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  multi?: boolean;
  max?: number;
  label?: string;
  scroll?: boolean;
  labelFor?: (o: string) => string;
}) {
  const { t } = useT();
  const toggle = (o: string) => {
    if (!multi) return onChange([o]);
    if (value.includes(o)) return onChange(value.filter((v) => v !== o));
    if (max && value.length >= max) return;
    onChange([...value, o]);
  };
  return (
    <div role={multi ? 'group' : 'radiogroup'} aria-label={label} className={cx('flex gap-2', scroll ? 'overflow-x-auto pb-1' : 'flex-wrap')}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            role={multi ? 'checkbox' : 'radio'}
            aria-checked={on}
            onClick={() => toggle(o)}
            className={cx(
              'h-chip shrink-0 rounded-full border px-[18px] text-body transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              on ? 'border-accent bg-accent font-semibold text-white' : 'border-border bg-card font-medium text-ink hover:bg-surface-alt',
            )}
          >
            {labelFor ? labelFor(o) : t(o)}
          </button>
        );
      })}
    </div>
  );
}

/** Image cards for a single choice (style, ceiling, toilet). */
export function PhotoChoice({ options, value, onChange, label }: { options: Record<string, string>; value?: string; onChange: (v: string) => void; label?: string }) {
  const { t } = useT();
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {Object.entries(options).map(([name, img]) => {
        const on = value === name;
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(name)}
            className={cx('overflow-hidden rounded-input border-2 bg-card text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', on ? 'border-accent' : 'border-transparent')}
          >
            <img src={img} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
            <span className={cx('flex items-center gap-1.5 px-2.5 py-2 text-small font-semibold', on ? 'text-accent' : 'text-ink')}>
              {on && <Check className="h-4 w-4" aria-hidden />}
              {t(name)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Counter({ label, sub, value, onChange, min = 0, max = 20 }: { label: string; sub?: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  const { t } = useT();
  const id = useId();
  const btn = 'flex h-11 w-11 items-center justify-center rounded-button border border-border bg-card text-ink hover:bg-surface-alt disabled:text-hint';
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <div id={id} className="text-body font-medium text-ink">
          {t(label)}
        </div>
        {sub && <div className="text-small text-muted">{t(sub)}</div>}
      </div>
      <button type="button" className={btn} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${t(label)} −`}>
        <Minus className="h-5 w-5" aria-hidden />
      </button>
      <output aria-labelledby={id} className="w-8 text-center text-[18px] font-semibold">
        {value}
      </output>
      <button type="button" className={btn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${t(label)} +`}>
        <Plus className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}

export function CheckRow({ label, checked, onChange, sub }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; sub?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className={cx(
          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-check border-2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent',
          checked ? 'border-accent bg-accent' : 'border-border bg-card',
        )}
      >
        {checked && <Check className="h-4 w-4 text-white" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body text-ink">{label}</span>
        {sub && <span className="block text-small text-muted">{sub}</span>}
      </span>
    </label>
  );
}

export function SwitchRow({ label, sub, checked, onChange }: { label: ReactNode; sub?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-body font-medium text-ink">
          {label}
        </label>
        {sub && <p className="text-small text-muted">{sub}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-8 w-[52px] shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', checked ? 'bg-accent' : 'bg-track')}
      >
        <span className={cx('absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'start-[24px]' : 'start-1')} />
      </button>
    </div>
  );
}

/** "Step n of 4" with segment bars (StepScaffold). */
export function Stepper({ step, total }: { step: number; total: number }) {
  const { t } = useT();
  return (
    <div>
      <p className="text-center text-body text-muted">{t('Step {n} of 4', { n: step }).replace('4', String(total))}</p>
      <div className="mt-2 flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={cx('h-1 flex-1 rounded-sm', i < step ? 'bg-accent' : 'bg-track')} />
        ))}
      </div>
    </div>
  );
}

/** Segmented pill tabs (ProjectFilterTabs). */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label?: string }) {
  const { t } = useT();
  return (
    <div role="tablist" aria-label={label} className="flex gap-2 overflow-x-auto">
      {tabs.map((tab) => {
        const on = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tab.value)}
            className={cx(
              'inline-flex h-chip shrink-0 items-center gap-1.5 rounded-full border px-[18px] text-body focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              on ? 'border-accent bg-accent font-semibold text-white' : 'border-border bg-card font-medium text-ink hover:bg-surface-alt',
            )}
          >
            {t(tab.label)}
            {tab.count !== undefined && tab.count > 0 && (
              <span className={cx('rounded-full px-1.5 text-tiny font-bold', on ? 'bg-white/20' : 'bg-bg text-muted')}>{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
