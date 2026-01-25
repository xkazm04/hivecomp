import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { act } from '@testing-library/react';
import {
  useWorkerStore,
  hasActiveJob,
  getJobProgressPercent,
  getCurrentJobId,
  isWorkerPaused,
  isGamingModeActive,
  getGamingModeRemainingMinutes,
  hasDailyWork,
  getActiveTimeFormatted,
  getCurrentLocalDateString,
  parseDateString,
  compareDateStrings,
} from './worker-store';
import type { JobProgress } from '@/types/worker';

describe('worker-store', () => {
  // Reset store state before each test
  beforeEach(() => {
    // Clear any persisted state
    localStorage.clear();

    // Reset store to initial state
    useWorkerStore.setState({
      status: 'idle',
      currentJob: null,
      pauseReason: null,
      imagesGeneratedToday: 0,
      activeTimeTodaySeconds: 0,
      isPaused: false,
      isGamingMode: false,
      gamingModeUntil: null,
      dailyStatsConfig: {
        timezone: 'UTC',
        lastResetDate: getCurrentLocalDateString(),
        lastResetCheckTimestamp: Date.now(),
      },
      dailyStatsHistory: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('initial state', () => {
    it('starts with idle status', () => {
      const { status } = useWorkerStore.getState();
      expect(status).toBe('idle');
    });

    it('has no current job initially', () => {
      const { currentJob } = useWorkerStore.getState();
      expect(currentJob).toBeNull();
    });

    it('is not paused initially', () => {
      const { isPaused } = useWorkerStore.getState();
      expect(isPaused).toBe(false);
    });

    it('has no gaming mode active initially', () => {
      const { isGamingMode, gamingModeUntil } = useWorkerStore.getState();
      expect(isGamingMode).toBe(false);
      expect(gamingModeUntil).toBeNull();
    });
  });

  describe('status management', () => {
    it('can set status', () => {
      act(() => {
        useWorkerStore.getState().setStatus('working');
      });

      expect(useWorkerStore.getState().status).toBe('working');
    });

    it('transitions through status correctly', () => {
      const { setStatus } = useWorkerStore.getState();

      act(() => setStatus('working'));
      expect(useWorkerStore.getState().status).toBe('working');

      act(() => setStatus('paused'));
      expect(useWorkerStore.getState().status).toBe('paused');

      act(() => setStatus('idle'));
      expect(useWorkerStore.getState().status).toBe('idle');
    });
  });

  describe('job management', () => {
    const mockJob: JobProgress = {
      jobId: 'job-123',
      modelId: 'sdxl-turbo',
      step: 5,
      totalSteps: 20,
      startedAt: Date.now(),
    };

    it('can set current job', () => {
      act(() => {
        useWorkerStore.getState().setCurrentJob(mockJob);
      });

      const { currentJob, status } = useWorkerStore.getState();
      expect(currentJob).toEqual(mockJob);
      expect(status).toBe('working');
    });

    it('transitions to idle when job is cleared', () => {
      act(() => {
        useWorkerStore.getState().setCurrentJob(mockJob);
        useWorkerStore.getState().setCurrentJob(null);
      });

      const { currentJob, status } = useWorkerStore.getState();
      expect(currentJob).toBeNull();
      expect(status).toBe('idle');
    });

    it('transitions to paused when job is cleared and isPaused is true', () => {
      act(() => {
        useWorkerStore.getState().setCurrentJob(mockJob);
        useWorkerStore.setState({ isPaused: true });
        useWorkerStore.getState().setCurrentJob(null);
      });

      expect(useWorkerStore.getState().status).toBe('paused');
    });

    it('updates job progress correctly', () => {
      act(() => {
        useWorkerStore.getState().setCurrentJob(mockJob);
        useWorkerStore.getState().updateJobProgress(10, 20);
      });

      const { currentJob } = useWorkerStore.getState();
      expect(currentJob?.step).toBe(10);
      expect(currentJob?.totalSteps).toBe(20);
    });
  });

  describe('pause/resume', () => {
    it('can pause worker', () => {
      act(() => {
        useWorkerStore.getState().pause();
      });

      const { isPaused, status, pauseReason } = useWorkerStore.getState();
      expect(isPaused).toBe(true);
      expect(status).toBe('paused');
      expect(pauseReason?.type).toBe('userManualPause');
    });

    it('can resume worker', () => {
      act(() => {
        useWorkerStore.getState().pause();
        useWorkerStore.getState().resume();
      });

      const { isPaused, status, pauseReason } = useWorkerStore.getState();
      expect(isPaused).toBe(false);
      expect(status).toBe('idle');
      expect(pauseReason).toBeNull();
    });

    it('sets isPaused flag during gaming mode without changing status', () => {
      act(() => {
        useWorkerStore.getState().enableGamingMode(30);
        useWorkerStore.getState().pause();
      });

      const { isPaused, status } = useWorkerStore.getState();
      expect(isPaused).toBe(true);
      expect(status).toBe('gaming'); // Status remains gaming
    });
  });

  describe('gaming mode', () => {
    it('can enable gaming mode', () => {
      vi.useFakeTimers();
      const now = Date.now();
      vi.setSystemTime(now);

      act(() => {
        useWorkerStore.getState().enableGamingMode(60);
      });

      const { isGamingMode, gamingModeUntil, status } = useWorkerStore.getState();
      expect(isGamingMode).toBe(true);
      expect(status).toBe('gaming');
      expect(gamingModeUntil).toBe(now + 60 * 60 * 1000);
    });

    it('can disable gaming mode', () => {
      act(() => {
        useWorkerStore.getState().enableGamingMode(60);
        useWorkerStore.getState().disableGamingMode();
      });

      const { isGamingMode, gamingModeUntil, status } = useWorkerStore.getState();
      expect(isGamingMode).toBe(false);
      expect(gamingModeUntil).toBeNull();
      expect(status).toBe('idle');
    });

    it('returns to paused state if isPaused was true when gaming mode ends', () => {
      act(() => {
        useWorkerStore.getState().pause();
        useWorkerStore.getState().enableGamingMode(60);
        useWorkerStore.getState().disableGamingMode();
      });

      const { status, isPaused } = useWorkerStore.getState();
      expect(status).toBe('paused');
      expect(isPaused).toBe(true);
    });

    it('auto-expires gaming mode when time passes', () => {
      vi.useFakeTimers();
      const now = Date.now();
      vi.setSystemTime(now);

      act(() => {
        useWorkerStore.getState().enableGamingMode(1); // 1 minute
      });

      // Advance time past expiration
      vi.setSystemTime(now + 2 * 60 * 1000); // 2 minutes later

      act(() => {
        const expired = useWorkerStore.getState().checkGamingModeExpiration();
        expect(expired).toBe(true);
      });

      const { isGamingMode, status } = useWorkerStore.getState();
      expect(isGamingMode).toBe(false);
      expect(status).toBe('idle');
    });
  });

  describe('daily stats', () => {
    it('can increment images', () => {
      act(() => {
        useWorkerStore.getState().incrementImages(5);
      });

      expect(useWorkerStore.getState().imagesGeneratedToday).toBe(5);
    });

    it('can increment active time', () => {
      act(() => {
        useWorkerStore.getState().incrementActiveTime(120);
      });

      expect(useWorkerStore.getState().activeTimeTodaySeconds).toBe(120);
    });

    it('can reset daily stats', () => {
      act(() => {
        useWorkerStore.getState().incrementImages(10);
        useWorkerStore.getState().incrementActiveTime(3600);
        useWorkerStore.getState().resetDailyStats();
      });

      const { imagesGeneratedToday, activeTimeTodaySeconds, dailyStatsHistory } =
        useWorkerStore.getState();
      expect(imagesGeneratedToday).toBe(0);
      expect(activeTimeTodaySeconds).toBe(0);
      expect(dailyStatsHistory.length).toBe(1); // Previous day archived
    });
  });

  describe('state invariants', () => {
    it('validates invariants correctly for valid state', () => {
      const violations = useWorkerStore.getState().validateInvariants();
      expect(violations).toHaveLength(0);
    });

    it('detects gaming status without flag', () => {
      useWorkerStore.setState({ status: 'gaming', isGamingMode: false });

      const violations = useWorkerStore.getState().validateInvariants();
      expect(violations).toContain('gamingStatusWithoutFlag');
    });

    it('detects gaming mode without expiration', () => {
      useWorkerStore.setState({ isGamingMode: true, gamingModeUntil: null });

      const violations = useWorkerStore.getState().validateInvariants();
      expect(violations).toContain('gamingModeWithoutExpiration');
    });

    it('fixes invariant violations', () => {
      useWorkerStore.setState({ status: 'gaming', isGamingMode: false });

      act(() => {
        useWorkerStore.getState().checkAndFixInvariants();
      });

      const { status, isGamingMode } = useWorkerStore.getState();
      expect(status).toBe('idle');
      expect(isGamingMode).toBe(false);
    });
  });
});

describe('worker-store selectors', () => {
  const mockJob: JobProgress = {
    jobId: 'job-456',
    modelId: 'flux-schnell',
    step: 15,
    totalSteps: 30,
    startedAt: Date.now(),
  };

  describe('hasActiveJob', () => {
    it('returns false when no job', () => {
      const state = { currentJob: null } as ReturnType<typeof useWorkerStore.getState>;
      expect(hasActiveJob(state)).toBe(false);
    });

    it('returns true when job exists', () => {
      const state = { currentJob: mockJob } as ReturnType<typeof useWorkerStore.getState>;
      expect(hasActiveJob(state)).toBe(true);
    });
  });

  describe('getJobProgressPercent', () => {
    it('returns 0 when no job', () => {
      const state = { currentJob: null } as ReturnType<typeof useWorkerStore.getState>;
      expect(getJobProgressPercent(state)).toBe(0);
    });

    it('calculates progress correctly', () => {
      const state = { currentJob: mockJob } as ReturnType<typeof useWorkerStore.getState>;
      expect(getJobProgressPercent(state)).toBe(50); // 15/30 = 50%
    });
  });

  describe('getCurrentJobId', () => {
    it('returns null when no job', () => {
      const state = { currentJob: null } as ReturnType<typeof useWorkerStore.getState>;
      expect(getCurrentJobId(state)).toBeNull();
    });

    it('returns job ID when job exists', () => {
      const state = { currentJob: mockJob } as ReturnType<typeof useWorkerStore.getState>;
      expect(getCurrentJobId(state)).toBe('job-456');
    });
  });

  describe('isWorkerPaused', () => {
    it('returns true when isPaused is true', () => {
      const state = { isPaused: true, status: 'idle' } as ReturnType<
        typeof useWorkerStore.getState
      >;
      expect(isWorkerPaused(state)).toBe(true);
    });

    it('returns true when status is paused', () => {
      const state = { isPaused: false, status: 'paused' } as ReturnType<
        typeof useWorkerStore.getState
      >;
      expect(isWorkerPaused(state)).toBe(true);
    });
  });

  describe('isGamingModeActive', () => {
    it('returns false when gaming mode is disabled', () => {
      const state = { isGamingMode: false, gamingModeUntil: null } as ReturnType<
        typeof useWorkerStore.getState
      >;
      expect(isGamingModeActive(state)).toBe(false);
    });

    it('returns true when gaming mode is active and not expired', () => {
      const state = {
        isGamingMode: true,
        gamingModeUntil: Date.now() + 60000,
      } as ReturnType<typeof useWorkerStore.getState>;
      expect(isGamingModeActive(state)).toBe(true);
    });
  });

  describe('getGamingModeRemainingMinutes', () => {
    it('returns 0 when gaming mode is disabled', () => {
      const state = { isGamingMode: false, gamingModeUntil: null } as ReturnType<
        typeof useWorkerStore.getState
      >;
      expect(getGamingModeRemainingMinutes(state)).toBe(0);
    });

    it('calculates remaining minutes correctly', () => {
      const state = {
        isGamingMode: true,
        gamingModeUntil: Date.now() + 5 * 60 * 1000, // 5 minutes from now
      } as ReturnType<typeof useWorkerStore.getState>;
      expect(getGamingModeRemainingMinutes(state)).toBe(5);
    });
  });

  describe('hasDailyWork', () => {
    it('returns false when no work done', () => {
      const state = {
        imagesGeneratedToday: 0,
        activeTimeTodaySeconds: 0,
      } as ReturnType<typeof useWorkerStore.getState>;
      expect(hasDailyWork(state)).toBe(false);
    });

    it('returns true when images generated', () => {
      const state = {
        imagesGeneratedToday: 5,
        activeTimeTodaySeconds: 0,
      } as ReturnType<typeof useWorkerStore.getState>;
      expect(hasDailyWork(state)).toBe(true);
    });
  });

  describe('getActiveTimeFormatted', () => {
    it('formats zero time correctly', () => {
      const state = { activeTimeTodaySeconds: 0 } as ReturnType<typeof useWorkerStore.getState>;
      expect(getActiveTimeFormatted(state)).toBe('00:00:00');
    });

    it('formats hours minutes seconds correctly', () => {
      const state = { activeTimeTodaySeconds: 3661 } as ReturnType<typeof useWorkerStore.getState>;
      expect(getActiveTimeFormatted(state)).toBe('01:01:01');
    });
  });
});

describe('date utility functions', () => {
  describe('getCurrentLocalDateString', () => {
    it('returns YYYY-MM-DD format', () => {
      const dateStr = getCurrentLocalDateString();
      expect(dateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe('parseDateString', () => {
    it('parses valid date string', () => {
      const date = parseDateString('2024-06-15');
      expect(date).toBeInstanceOf(Date);
      expect(date?.getFullYear()).toBe(2024);
      expect(date?.getMonth()).toBe(5); // June is month 5 (0-indexed)
      expect(date?.getDate()).toBe(15);
    });

    it('returns null for invalid format', () => {
      expect(parseDateString('invalid')).toBeNull();
      expect(parseDateString('2024/06/15')).toBeNull();
    });
  });

  describe('compareDateStrings', () => {
    it('returns 0 for same dates', () => {
      expect(compareDateStrings('2024-06-15', '2024-06-15')).toBe(0);
    });

    it('returns -1 when first date is earlier', () => {
      expect(compareDateStrings('2024-06-14', '2024-06-15')).toBe(-1);
    });

    it('returns 1 when first date is later', () => {
      expect(compareDateStrings('2024-06-16', '2024-06-15')).toBe(1);
    });
  });
});
