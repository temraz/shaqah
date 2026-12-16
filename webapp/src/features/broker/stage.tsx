import { useT } from '@/i18n';
import { Pill, type Tone } from '@/components/ui';
import { money } from '@/lib/format';
import type { Stage } from '@/api/types';

export const STAGE_TONE: Record<Stage, Tone> = {
  'Visit scheduled': 'info',
  Visited: 'info',
  Negotiating: 'warn',
  Won: 'success',
  Lost: 'neutral',
};

export function StagePill({ stage }: { stage: Stage }) {
  const { t } = useT();
  return <Pill tone={STAGE_TONE[stage]}>{t(stage)}</Pill>;
}

/** A deal note in the reader's language: stage moves and offers are written by the system in English. */
export function useNoteText() {
  const { t, lang } = useT();
  return (text: string) => {
    if (text.startsWith('Stage: ')) return t('Moved to {s}', { s: t(text.slice(7)) });
    const offer = /^Offer: EGP ([\d,]+) \/ month$/.exec(text);
    if (offer) return t('Offer {x}', { x: money(lang, Number(offer[1].replace(/,/g, ''))) });
    const proof = /^Commission proof uploaded: EGP ([\d,]+)$/.exec(text);
    if (proof) return t('Commission proof uploaded · {x}', { x: money(lang, Number(proof[1].replace(/,/g, ''))) });
    return t(text);
  };
}
