/**
 * Type declarations for focus-visible polyfill
 * @see https://github.com/WICG/focus-visible
 */
declare module 'focus-visible' {
  /**
   * The focus-visible polyfill applies .focus-visible class to elements
   * that should show a visible focus indicator (keyboard navigation).
   *
   * When imported, the polyfill automatically:
   * 1. Adds js-focus-visible class to document element
   * 2. Adds focus-visible class to focused elements that should show focus
   * 3. Removes focus-visible class when focus was from mouse/touch
   */
  const focusVisible: void;
  export default focusVisible;
}
