import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import type { GpuDevice, GpuStats, GpuVendor } from '@/types/gpu';
import type { RawGpuStats } from '@/lib/tauri';

// ============================================================================
// Mock Tauri Invoke
// ============================================================================

type MockInvokeHandler = (cmd: string, args?: Record<string, unknown>) => unknown;

let mockInvokeHandler: MockInvokeHandler | null = null;

/**
 * Set up a mock handler for Tauri invoke calls.
 * Call this in your test's beforeEach to define mock responses.
 *
 * @example
 * ```ts
 * beforeEach(() => {
 *   mockTauriInvoke((cmd, args) => {
 *     if (cmd === 'fetch_gpu_stats') {
 *       return createMockRawGpuStats();
 *     }
 *     return undefined;
 *   });
 * });
 * ```
 */
export function mockTauriInvoke(handler: MockInvokeHandler): void {
  mockInvokeHandler = handler;
}

/**
 * Clear the mock Tauri invoke handler.
 * Call this in your test's afterEach to clean up.
 */
export function clearTauriMock(): void {
  mockInvokeHandler = null;
}

/**
 * Get the current mock invoke handler for testing.
 * Useful if you need to verify invoke was called.
 */
export function getMockInvokeHandler(): MockInvokeHandler | null {
  return mockInvokeHandler;
}

// Mock the tauri module
vi.mock('@/lib/tauri', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/tauri')>();
  return {
    ...original,
    isTauri: () => false,
    invoke: vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
      if (mockInvokeHandler) {
        return mockInvokeHandler(cmd, args);
      }
      // Default mock responses
      return undefined;
    }),
    listen: vi.fn(() => Promise.resolve(() => {})),
  };
});

// ============================================================================
// Mock Data Factories
// ============================================================================

/**
 * Create a mock GpuDevice for testing.
 *
 * @example
 * ```ts
 * const gpu = createMockGpuDevice({ name: 'RTX 4090', vramTotalMb: 24576 });
 * ```
 */
export function createMockGpuDevice(overrides: Partial<GpuDevice> = {}): GpuDevice {
  return {
    id: 'gpu-0',
    name: 'NVIDIA GeForce RTX 3080',
    vendor: 'nvidia' as GpuVendor,
    vramTotalMb: 10240,
    vramUsedMb: 2048,
    computeCapability: '8.6',
    driverVersion: '535.154.05',
    pciBusId: '0000:01:00.0',
    ...overrides,
  };
}

/**
 * Create mock GpuStats for testing.
 *
 * @example
 * ```ts
 * const stats = createMockGpuStats({ temperatureCelsius: 75 });
 * ```
 */
export function createMockGpuStats(overrides: Partial<GpuStats> = {}): GpuStats {
  return {
    gpuId: 'gpu-0',
    temperatureCelsius: 65,
    utilizationPercent: 45,
    memoryUtilizationPercent: 35,
    vramUsedMb: 3584,
    vramFreeMb: 6656,
    fanSpeedPercent: 50,
    powerDrawWatts: 180,
    powerLimitWatts: 320,
    timestamp: Date.now(),
    ...overrides,
  };
}

/**
 * Create mock RawGpuStats (as returned from Tauri backend) for testing.
 *
 * @example
 * ```ts
 * const rawStats = createMockRawGpuStats({ temperature: 70 });
 * ```
 */
export function createMockRawGpuStats(overrides: Partial<RawGpuStats> = {}): RawGpuStats {
  return {
    temperature: 65,
    utilization_gpu: 45,
    utilization_memory: 35,
    memory_used_mb: 3584,
    memory_total_mb: 10240,
    power_draw_watts: 180,
    power_limit_watts: 320,
    fan_speed: 50,
    clock_core_mhz: 1800,
    clock_memory_mhz: 9500,
    ...overrides,
  };
}

// ============================================================================
// Zustand Store Testing Utilities
// ============================================================================

/**
 * Reset a Zustand store to its initial state.
 * Useful for ensuring clean state between tests.
 *
 * @example
 * ```ts
 * import { useWorkerStore } from '@/stores/worker-store';
 *
 * afterEach(() => {
 *   resetZustandStore(useWorkerStore);
 * });
 * ```
 */
export function resetZustandStore<T>(
  store: { getState: () => T; setState: (state: Partial<T>) => void },
  initialState: Partial<T>
): void {
  store.setState(initialState);
}

// ============================================================================
// Custom Render with Providers
// ============================================================================

interface WrapperProps {
  children: ReactNode;
}

/**
 * Default wrapper for rendering components.
 * Add providers (Router, Theme, etc.) as needed.
 */
function DefaultWrapper({ children }: WrapperProps): ReactElement {
  return <>{children}</>;
}

interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  wrapper?: React.ComponentType<WrapperProps>;
}

/**
 * Custom render function that wraps components with necessary providers.
 * Use this instead of the default render from @testing-library/react.
 *
 * @example
 * ```tsx
 * const { getByText } = renderWithProviders(<Button>Click me</Button>);
 * expect(getByText('Click me')).toBeInTheDocument();
 * ```
 */
export function renderWithProviders(
  ui: ReactElement,
  options: CustomRenderOptions = {}
): RenderResult & { user: ReturnType<typeof userEvent.setup> } {
  const { wrapper: Wrapper = DefaultWrapper, ...renderOptions } = options;

  const user = userEvent.setup();

  const result = render(ui, {
    wrapper: Wrapper,
    ...renderOptions,
  });

  return {
    ...result,
    user,
  };
}

// Re-export everything from @testing-library/react
export * from '@testing-library/react';
export { userEvent };
