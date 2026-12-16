import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useT } from '@/i18n';
import { IconButton } from '@/components/ui';

/** Screen title with an optional back arrow (points the reading direction) and actions. */
export function PageHeader({ title, sub, back, actions }: { title: ReactNode; sub?: ReactNode; back?: string | true; actions?: ReactNode }) {
  const { t, ar } = useT();
  const nav = useNavigate();
  return (
    <div className="mb-5 flex items-start gap-2">
      {back && (
        <IconButton
          icon={ar ? ArrowRight : ArrowLeft}
          label={t('Back')}
          onClick={() => (back === true ? nav(-1) : nav(back))}
          className="-ms-2 mt-0.5"
        />
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-h1 text-ink">{title}</h1>
        {sub && <p className="mt-1.5 text-body text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
