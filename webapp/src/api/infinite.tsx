// Lazy-loaded lists: 20 items per request, the next 20 load when the end of the list scrolls into view.
import { useEffect, useRef } from 'react';
import { keepPreviousData, useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useT } from '@/i18n';
import { get } from './client';

export const PAGE_SIZE = 20;

/**
 * Pages through `path` with ?limit=20&offset=N. `pick` reads the items out of a page when the endpoint
 * wraps them (for example { items, total }); by default the page itself is the array.
 */
export function useInfiniteList<T, P = T[]>(key: QueryKey, path: string, opts: { pick?: (page: P) => T[]; enabled?: boolean; refetchInterval?: number } = {}) {
  const pick = opts.pick ?? ((p: P) => p as unknown as T[]);
  const q = useInfiniteQuery({
    queryKey: key,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get<P>(`${path}${path.includes('?') ? '&' : '?'}limit=${PAGE_SIZE}&offset=${pageParam}`),
    getNextPageParam: (last, all) => (pick(last).length === PAGE_SIZE ? all.length * PAGE_SIZE : undefined),
    enabled: opts.enabled,
    refetchInterval: opts.refetchInterval,
    placeholderData: keepPreviousData, // changing a filter keeps the old list on screen until the new one arrives
  });
  return {
    items: q.data?.pages.flatMap(pick) ?? [],
    first: q.data?.pages[0],
    isLoading: q.isLoading,
    hasMore: !!q.hasNextPage,
    loadingMore: q.isFetchingNextPage,
    loadMore: () => void q.fetchNextPage(),
  };
}

/** Put at the end of a list: loads the next page when it scrolls into view, and shows a small spinner while loading. */
export function LoadMore({ list, className }: { list: { hasMore: boolean; loadingMore: boolean; loadMore: () => void }; className?: string }) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const { hasMore, loadingMore, loadMore } = list;
  useEffect(() => {
    const el = ref.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && !loadingMore && loadMore(), { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadingMore, loadMore]);
  if (!hasMore && !loadingMore) return null;
  return (
    <div ref={ref} className={className ?? 'flex justify-center py-6'}>
      <button type="button" onClick={loadMore} className="inline-flex items-center gap-2 text-small text-muted hover:text-accent">
        <Loader2 className={loadingMore ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden />
        {t(loadingMore ? 'Loading more…' : 'Load more')}
      </button>
    </div>
  );
}
