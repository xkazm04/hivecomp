/**
 * @deprecated This store is deprecated. Use `useEarningsDomainStore` from '@/stores/earnings-domain-store' instead.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { useEarningsStore } from '@/stores/earnings-store';
 *
 * // New usage:
 * import { useEarningsDomainStore } from '@/stores/earnings-domain-store';
 * // Or use specific selectors from the domain store
 * ```
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@/lib/tauri';
import { debouncedStorage } from '@/lib/debounced-storage';
import type {
  DailyEarning,
  EarningsStats,
  EarningsFetchStatus,
  EarningsSummary,
} from '@/types/earnings';

interface EarningsState {
  todayCents: number;
  thisWeekCents: number;
  thisMonthCents: number;
  allTimeCents: number;
  pendingPayoutCents: number;
  dailyHistory: DailyEarning[];

  // Fetch status tracking
  fetchStatus: EarningsFetchStatus;
  errorMessage: string | null;
  lastFetchedAt: number | null;
  isLoading: boolean;

  // Actions
  addEarning: (amountCents: number) => void;
  setStats: (stats: EarningsStats) => void;
  setDailyHistory: (history: DailyEarning[]) => void;
  resetToday: () => void;
  setFromSummary: (summary: EarningsSummary) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  fetchEarnings: () => Promise<EarningsSummary>;
}

export const useEarningsStore = create<EarningsState>()(
  persist(
    (set) => ({
      todayCents: 0,
      thisWeekCents: 0,
      thisMonthCents: 0,
      allTimeCents: 0,
      pendingPayoutCents: 0,
      dailyHistory: [],
      fetchStatus: 'success' as EarningsFetchStatus,
      errorMessage: null,
      lastFetchedAt: null,
      isLoading: false,

      addEarning: (amountCents) =>
        set((state) => ({
          todayCents: state.todayCents + amountCents,
          thisWeekCents: state.thisWeekCents + amountCents,
          thisMonthCents: state.thisMonthCents + amountCents,
          allTimeCents: state.allTimeCents + amountCents,
        })),

      setStats: (stats) =>
        set({
          todayCents: stats.todayCents,
          thisWeekCents: stats.thisWeekCents,
          thisMonthCents: stats.thisMonthCents,
          allTimeCents: stats.allTimeCents,
          pendingPayoutCents: stats.pendingPayoutCents,
        }),

      setDailyHistory: (history) => set({ dailyHistory: history }),

      resetToday: () => set({ todayCents: 0 }),

      setFromSummary: (summary) =>
        set({
          allTimeCents: summary.total_credits,
          pendingPayoutCents: summary.pending_credits,
          fetchStatus: summary.fetch_status,
          errorMessage: summary.error_message,
          lastFetchedAt: summary.last_fetched_at,
          isLoading: false,
        }),

      setLoading: (loading) => set({ isLoading: loading }),

      setError: (error) =>
        set({
          errorMessage: error,
          fetchStatus: error ? 'error' : 'success',
          isLoading: false,
        }),

      fetchEarnings: async () => {
        set({ isLoading: true });
        try {
          const earnings = await invoke<EarningsSummary>('get_earnings_summary');
          set({
            allTimeCents: earnings.total_credits,
            pendingPayoutCents: earnings.pending_credits,
            fetchStatus: earnings.fetch_status,
            errorMessage: earnings.error_message,
            lastFetchedAt: earnings.last_fetched_at,
            isLoading: false,
          });
          return earnings;
        } catch (error) {
          set({
            errorMessage: String(error),
            fetchStatus: 'error',
            isLoading: false,
          });
          throw error;
        }
      },
    }),
    {
      name: 'gpu-hive-earnings',
      storage: debouncedStorage,
    }
  )
);
