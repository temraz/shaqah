import { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { useT } from '@/i18n';
import type { Area } from '@/lib/areas';
import { AREAS, AREA_GROUPS } from '@/lib/areas';
import { Input, Modal } from '@/components/ui';

/** Searchable, grouped list of Cairo and Giza areas (from Shattab). */
export function AreaPicker({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value?: string; onPick: (a: Area) => void }) {
  const { t } = useT();
  const [q, setQ] = useState('');
  const areas = AREAS;
  const allGroups = AREA_GROUPS;
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const match = (a: Area) => !needle || a.name.toLowerCase().includes(needle) || t(a.name).includes(q.trim()) || t(a.short).includes(q.trim());
    return allGroups.map((g) => ({ g, items: areas.filter((a) => a.group === g && match(a)) })).filter((x) => x.items.length);
  }, [q, t, areas, allGroups]);
  return (
    <Modal open={open} onClose={onClose} title={t('Select city / area')}>
      <Input autoFocus placeholder={t('Search Cairo, Giza and October areas')} value={q} onChange={(e) => setQ(e.target.value)} prefix="" aria-label={t('Search Cairo, Giza and October areas')} />
      <div className="mt-3 max-h-[55vh] overflow-y-auto">
        {groups.length === 0 && (
          <p className="flex items-center gap-2 py-6 text-body text-muted">
            <Search className="h-4 w-4" aria-hidden />
            {t('No matching area')}
          </p>
        )}
        {groups.map(({ g, items }) => (
          <div key={g} className="mb-3">
            <h3 className="sticky top-0 bg-card py-1.5 text-small font-semibold text-muted">{t(g)}</h3>
            <ul>
              {items.map((a) => (
                <li key={a.name}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(a);
                      onClose();
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-button px-2 text-start text-body text-ink hover:bg-surface-alt"
                  >
                    <span className="flex-1">{t(a.name)}</span>
                    {value === a.name && <Check className="h-5 w-5 text-accent" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}
