// Search-friendly area pages (/rent/new-cairo, /rent/new-cairo/furnished) and page titles.
// The server renders the same pages for search engines (backend internal/app/seo.go, seo_areas.go).
import { useEffect } from 'react';
import { AREAS, AREA_SHORTS } from './areas';

export const areaSlug = (short: string) =>
  short
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const AREA_PAGES = AREA_SHORTS.map((short) => ({ short, slug: areaSlug(short), group: AREAS.find((a) => a.short === short)?.group ?? '' }));

export const FURNISHING_SLUGS: Record<string, string> = { furnished: 'Furnished', 'semi-furnished': 'Semi-furnished', unfurnished: 'Unfurnished' };

/** The areas linked from the site's footer. */
export const POPULAR_AREAS = ['New Cairo', 'Sheikh Zayed', '6th of October', 'Maadi', 'Nasr City', 'Heliopolis', 'El Rehab', 'Madinaty'];

/** Sets the browser tab's title for the page; the server sends the same title on first load. */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} | شقة Shaqah`;
  }, [title]);
}
