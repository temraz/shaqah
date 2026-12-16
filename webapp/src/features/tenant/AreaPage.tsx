// Apartments for rent in one area, optionally by furnishing: /rent/:slug and /rent/:slug/:furn.
// Built for search ("شقق للإيجار في التجمع الخامس"); /rent lists every area.
import { Link, Navigate, useParams } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { useT } from '@/i18n';
import { AREA_GROUPS } from '@/lib/areas';
import { AREA_PAGES, FURNISHING_SLUGS, usePageTitle } from '@/lib/seo';
import { PageHeader } from '@/layouts/PageHeader';
import { BrowsePage } from './BrowsePage';

function AreaLinks({ group, current, furn }: { group?: string; current?: string; furn?: string }) {
  const { t } = useT();
  const pages = AREA_PAGES.filter((p) => (!group || p.group === group) && p.slug !== current);
  if (!pages.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {pages.map((p) => (
        <li key={p.slug}>
          <Link to={`/rent/${p.slug}${furn ? `/${furn}` : ''}`} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-small hover:bg-surface-alt">
            <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden />
            {t(p.short)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AreaPage() {
  const { slug, furn } = useParams();
  const { t } = useT();
  const page = AREA_PAGES.find((p) => p.slug === slug);
  const furnishing = furn ? FURNISHING_SLUGS[furn] : undefined;
  const area = page ? t(page.short) : '';
  const title = furnishing ? t('{f} apartments for rent in {area}', { f: t(furnishing), area }) : t('Apartments for rent in {area}', { area });
  usePageTitle(page ? title : undefined);
  if (!page || (furn && !furnishing)) return <Navigate to="/rent" replace />;
  return (
    <BrowsePage
      key={`${slug}/${furn ?? ''}`}
      preset={{ area: page.short, furnishing: furnishing ? [furnishing] : [] }}
      title={title}
      below={
        <div className="mt-10 space-y-6">
          <section>
            <h2 className="mb-3 text-title">{t('By furnishing')}</h2>
            <ul className="flex flex-wrap gap-2">
              {Object.entries(FURNISHING_SLUGS)
                .filter(([s]) => s !== furn)
                .map(([s, v]) => (
                  <li key={s}>
                    <Link to={`/rent/${page.slug}/${s}`} className="inline-flex rounded-full border border-border bg-card px-3 py-1.5 text-small hover:bg-surface-alt">
                      {t('{f} apartments for rent in {area}', { f: t(v), area })}
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
          <section>
            <h2 className="mb-3 text-title">{t('Nearby areas')}</h2>
            <AreaLinks group={page.group} current={page.slug} furn={furn} />
          </section>
        </div>
      }
    />
  );
}

export function AreasIndexPage() {
  const { t } = useT();
  usePageTitle(t('Apartments for rent in Cairo and Giza'));
  return (
    <div className="mx-auto max-w-page px-4 py-6 md:px-6 md:py-8">
      <PageHeader title={t('Apartments for rent in Cairo and Giza')} sub={t('Pick an area to see every apartment for rent there.')} />
      <div className="space-y-6">
        {AREA_GROUPS.map((g) => (
          <section key={g}>
            <h2 className="mb-3 text-title">{t(g)}</h2>
            <AreaLinks group={g} />
          </section>
        ))}
        <Link to="/apartments" className="inline-block font-semibold text-accent">
          {t('See all apartments with filters')}
        </Link>
      </div>
    </div>
  );
}
