import { useState, useCallback, type MouseEvent, type RefObject } from 'react';
import type { ToastItem, ToastOrigin } from '@/components/ui/Toast';

let toastIdCounter = 0;

/**
 * Captures the center coordinates of an element from a mouse event or ref.
 * Use this to get origin coordinates for origin-aware toast animations.
 */
export function captureToastOrigin(
  eventOrRef: MouseEvent | RefObject<HTMLElement | null> | HTMLElement | null
): ToastOrigin | undefined {
  if (!eventOrRef) return undefined;

  // Handle MouseEvent
  if ('currentTarget' in eventOrRef && eventOrRef.currentTarget instanceof HTMLElement) {
    const rect = eventOrRef.currentTarget.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  // Handle RefObject
  if ('current' in eventOrRef && eventOrRef.current instanceof HTMLElement) {
    const rect = eventOrRef.current.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  // Handle direct HTMLElement
  if (eventOrRef instanceof HTMLElement) {
    const rect = eventOrRef.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  return undefined;
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((toast: Omit<ToastItem, 'id'>): string => {
    const id = `toast-${++toastIdCounter}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    return id;
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  return {
    toasts,
    addToast,
    removeToast,
    clearToasts,
  };
}
