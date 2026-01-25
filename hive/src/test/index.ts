/**
 * Test utilities for the Hive application.
 *
 * @example
 * ```tsx
 * import { renderWithProviders, createMockGpuDevice, mockTauriInvoke } from '@/test';
 *
 * describe('MyComponent', () => {
 *   beforeEach(() => {
 *     mockTauriInvoke((cmd) => {
 *       if (cmd === 'fetch_gpu_stats') {
 *         return createMockRawGpuStats();
 *       }
 *     });
 *   });
 *
 *   it('renders correctly', () => {
 *     const { getByText } = renderWithProviders(<MyComponent />);
 *     expect(getByText('Hello')).toBeInTheDocument();
 *   });
 * });
 * ```
 */

export * from './test-utils';
