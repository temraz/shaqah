// Print and PDF for a lease: both use the same A4 copy of the contract preview, rendered on its own
// outside the app (a portal on <body>), so neither the page around it nor the screen width changes the layout.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, Printer } from 'lucide-react';
import { useT } from '@/i18n';
import { Button, useToast } from '@/components/ui';
import type { Apartment, Contract } from '@/api/types';
import { LeaseDocument } from './LeaseDocument';

const ID = 'lease-print';

/** The A4 copy used by print and PDF. Hidden on screen; the only thing on the page when printing. */
function PrintCopy({ c, a }: { c: Contract; a: Apartment }) {
  return createPortal(
    <div id={ID} aria-hidden className='lease-print'>
      <LeaseDocument c={c} a={a} paper />
    </div>,
    document.body,
  );
}

export function ContractExport({
  c,
  a,
  before,
  size = 'md',
}: {
  c: Contract;
  a: Apartment;
  before?: () => Promise<void> | void;
  size?: 'sm' | 'md';
}) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const name = `shaqah-lease-${(c.tenant_label || c.tenant_name || 'contract').replace(/\s+/g, '-')}-${c.start || 'draft'}.pdf`;

  const print = async () => {
    await before?.();
    window.print();
  };

  const pdf = async () => {
    setBusy(true);
    try {
      await before?.();
      const el = document.getElementById(ID)!;
      el.classList.add('lease-print--capture');
      await document.fonts.ready;
      const html2pdf = (await import('html2pdf.js')).default;
      // html2pdf's types leave out `pagebreak`, which it supports.
      const options = {
        margin: [12, 12, 12, 12],
        filename: name,
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['legacy', 'css'], avoid: ['li', 'tr', 'h2', 'h3', '.lease-signatures'] },
      };
      await html2pdf()
        .set(options as never)
        .from(el.firstElementChild as HTMLElement)
        .save();
      el.classList.remove('lease-print--capture');
    } catch {
      toast(t('Could not create the PDF. Try again.'), 'error');
    } finally {
      document.getElementById(ID)?.classList.remove('lease-print--capture');
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant='secondary'
        size={size}
        icon={Printer}
        onClick={() => void print()}
      >
        {t('Print')}
      </Button>
      <Button
        variant='secondary'
        size={size}
        icon={FileDown}
        loading={busy}
        onClick={() => void pdf()}
      >
        {t('Download PDF')}
      </Button>
      <PrintCopy c={c} a={a} />
    </>
  );
}
