import { useState, useCallback } from 'react';

interface UseClipboardResult {
  /** Whether the last copy operation was successful */
  copied: boolean;
  /** Copy text to clipboard */
  copyToClipboard: (text: string) => Promise<boolean>;
  /** Reset the copied state */
  reset: () => void;
}

/**
 * Hook for copying text to clipboard with success feedback
 * @param resetDelay - Delay in ms before resetting copied state (default: 2000)
 */
export function useClipboard(resetDelay: number = 2000): UseClipboardResult {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = useCallback(
    async (text: string): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), resetDelay);
        return true;
      } catch (err) {
        console.error('Failed to copy to clipboard:', err);
        // Fallback for older browsers
        try {
          const textArea = document.createElement('textarea');
          textArea.value = text;
          textArea.style.position = 'fixed';
          textArea.style.left = '-999999px';
          textArea.style.top = '-999999px';
          document.body.appendChild(textArea);
          textArea.focus();
          textArea.select();
          const result = document.execCommand('copy');
          document.body.removeChild(textArea);
          if (result) {
            setCopied(true);
            setTimeout(() => setCopied(false), resetDelay);
            return true;
          }
        } catch {
          console.error('Fallback copy failed');
        }
        return false;
      }
    },
    [resetDelay]
  );

  const reset = useCallback(() => {
    setCopied(false);
  }, []);

  return { copied, copyToClipboard, reset };
}

export default useClipboard;
