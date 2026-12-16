// Shared queries and mutations.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui';
import { useT } from '@/i18n';
import { del, get, put } from './client';
import { useMe } from './session';
import type { Settings } from './types';

/** Public commission rates (GET /config). */
export function useConfig() {
  return useQuery({ queryKey: ['config'], queryFn: () => get<Settings>('/config'), staleTime: 60_000 });
}

/** The tenant's saved apartment ids and a toggle; null for anyone else. */
export function useSaved() {
  const me = useMe();
  const qc = useQueryClient();
  const isTenant = me?.role === 'tenant';
  const q = useQuery({ queryKey: ['saved', 'ids'], queryFn: () => get<string[]>('/me/saved/ids'), enabled: isTenant });
  const toggle = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => (on ? put(`/me/saved/${id}`) : del(`/me/saved/${id}`)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['saved'] });
      void qc.invalidateQueries({ queryKey: ['apartment'] });
    },
  });
  const ids = q.data ?? [];
  return isTenant ? { ids, loading: q.isLoading, toggle: (id: string) => toggle.mutate({ id, on: !ids.includes(id) }) } : null;
}

/** Toast an API error in the current language. */
export function useErrorToast() {
  const toast = useToast();
  const { t } = useT();
  return (e: unknown) => toast(t(e instanceof Error ? e.message : 'Something went wrong'), 'error');
}

/** Runs an API call, refreshes every screen's data and reports errors. */
export function useAct() {
  const qc = useQueryClient();
  const onError = useErrorToast();
  return useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => qc.invalidateQueries(),
    onError,
  });
}
