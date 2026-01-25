import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';

/**
 * Focus source types - tracks how an element received focus
 */
export type FocusSource = 'keyboard' | 'mouse' | 'touch' | 'unknown';

/**
 * FocusManager context value
 */
interface FocusManagerContextValue {
  /** Current focus source - keyboard, mouse, touch, or unknown */
  focusSource: FocusSource;
  /** Whether focus was triggered by keyboard (Tab, arrow keys, etc.) */
  isKeyboardFocus: boolean;
  /** Whether the focus-visible polyfill is active */
  isPolyfillActive: boolean;
}

const FocusManagerContext = createContext<FocusManagerContextValue | null>(null);

/**
 * Props for the FocusManagerProvider component
 */
interface FocusManagerProviderProps {
  children: ReactNode;
}

/**
 * FocusManagerProvider - Tracks focus source (keyboard vs mouse/touch)
 * and applies appropriate focus-visible styling across all browsers.
 *
 * This provider:
 * 1. Loads the focus-visible polyfill for Safari compatibility
 * 2. Tracks the most recent input modality (keyboard, mouse, touch)
 * 3. Adds a 'js-focus-visible' class to the document when using keyboard
 * 4. Provides context for components to conditionally show focus rings
 *
 * @example
 * ```tsx
 * // Wrap your app with the provider
 * <FocusManagerProvider>
 *   <App />
 * </FocusManagerProvider>
 *
 * // Use in components
 * const { isKeyboardFocus } = useFocusManager();
 * ```
 */
export function FocusManagerProvider({ children }: FocusManagerProviderProps) {
  const [focusSource, setFocusSource] = useState<FocusSource>('unknown');
  const [isPolyfillActive, setIsPolyfillActive] = useState(false);

  // Load focus-visible polyfill
  useEffect(() => {
    // Import the focus-visible polyfill
    // It automatically adds .focus-visible class to elements focused via keyboard
    import('focus-visible')
      .then(() => {
        setIsPolyfillActive(true);
      })
      .catch((err) => {
        console.warn('Failed to load focus-visible polyfill:', err);
      });
  }, []);

  // Track keyboard events
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Tab, Arrow keys, Enter, Space indicate keyboard navigation
    if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(e.key)) {
      setFocusSource('keyboard');
      document.documentElement.classList.add('using-keyboard');
    }
  }, []);

  // Track mouse events
  const handleMouseDown = useCallback(() => {
    setFocusSource('mouse');
    document.documentElement.classList.remove('using-keyboard');
  }, []);

  // Track touch events
  const handleTouchStart = useCallback(() => {
    setFocusSource('touch');
    document.documentElement.classList.remove('using-keyboard');
  }, []);

  // Set up event listeners
  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('touchstart', handleTouchStart, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('touchstart', handleTouchStart, true);
    };
  }, [handleKeyDown, handleMouseDown, handleTouchStart]);

  // Add js-focus-visible class to enable polyfill styles
  useEffect(() => {
    if (isPolyfillActive) {
      document.documentElement.classList.add('js-focus-visible');
    }
    return () => {
      document.documentElement.classList.remove('js-focus-visible');
    };
  }, [isPolyfillActive]);

  const value: FocusManagerContextValue = {
    focusSource,
    isKeyboardFocus: focusSource === 'keyboard',
    isPolyfillActive,
  };

  return <FocusManagerContext.Provider value={value}>{children}</FocusManagerContext.Provider>;
}

/**
 * Hook to access focus management context
 *
 * @returns Focus management context with current focus source and helpers
 * @throws Error if used outside of FocusManagerProvider
 *
 * @example
 * ```tsx
 * function MyButton() {
 *   const { isKeyboardFocus } = useFocusManager();
 *
 *   return (
 *     <button
 *       className={cn(
 *         'btn',
 *         isKeyboardFocus && 'ring-2 ring-cyan-500'
 *       )}
 *     >
 *       Click me
 *     </button>
 *   );
 * }
 * ```
 */
export function useFocusManager(): FocusManagerContextValue {
  const context = useContext(FocusManagerContext);

  if (!context) {
    throw new Error('useFocusManager must be used within a FocusManagerProvider');
  }

  return context;
}

/**
 * Optional hook that returns a safe default when used outside provider
 * Use this for components that may be rendered without the provider
 */
export function useFocusManagerSafe(): FocusManagerContextValue {
  const context = useContext(FocusManagerContext);

  return (
    context ?? {
      focusSource: 'unknown',
      isKeyboardFocus: false,
      isPolyfillActive: false,
    }
  );
}
