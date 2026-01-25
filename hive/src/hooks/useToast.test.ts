import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useToast, captureToastOrigin } from './useToast';

describe('useToast', () => {
  describe('initial state', () => {
    it('starts with empty toasts array', () => {
      const { result } = renderHook(() => useToast());
      expect(result.current.toasts).toEqual([]);
    });
  });

  describe('addToast', () => {
    it('adds a toast with generated id', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        result.current.addToast({ message: 'Test message', variant: 'success' });
      });

      expect(result.current.toasts).toHaveLength(1);
      expect(result.current.toasts[0].message).toBe('Test message');
      expect(result.current.toasts[0].variant).toBe('success');
      expect(result.current.toasts[0].id).toMatch(/^toast-\d+$/);
    });

    it('returns the toast id', () => {
      const { result } = renderHook(() => useToast());

      let toastId: string;
      act(() => {
        toastId = result.current.addToast({ message: 'Test' });
      });

      expect(toastId!).toBe(result.current.toasts[0].id);
    });

    it('adds multiple toasts', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        result.current.addToast({ message: 'Toast 1', variant: 'info' });
        result.current.addToast({ message: 'Toast 2', variant: 'error' });
        result.current.addToast({ message: 'Toast 3', variant: 'warning' });
      });

      expect(result.current.toasts).toHaveLength(3);
      expect(result.current.toasts.map((t) => t.message)).toEqual([
        'Toast 1',
        'Toast 2',
        'Toast 3',
      ]);
    });

    it('preserves all toast properties', () => {
      const { result } = renderHook(() => useToast());
      const undoAction = vi.fn();

      act(() => {
        result.current.addToast({
          message: 'Action completed',
          variant: 'success',
          duration: 3000,
          undoAction,
          undoLabel: 'Undo action',
          origin: { x: 100, y: 200 },
        });
      });

      const toast = result.current.toasts[0];
      expect(toast.message).toBe('Action completed');
      expect(toast.variant).toBe('success');
      expect(toast.duration).toBe(3000);
      expect(toast.undoAction).toBe(undoAction);
      expect(toast.undoLabel).toBe('Undo action');
      expect(toast.origin).toEqual({ x: 100, y: 200 });
    });
  });

  describe('removeToast', () => {
    it('removes a toast by id', () => {
      const { result } = renderHook(() => useToast());

      let toastId: string;
      act(() => {
        toastId = result.current.addToast({ message: 'To be removed' });
      });

      expect(result.current.toasts).toHaveLength(1);

      act(() => {
        result.current.removeToast(toastId);
      });

      expect(result.current.toasts).toHaveLength(0);
    });

    it('only removes the specified toast', () => {
      const { result } = renderHook(() => useToast());

      let toastIdToRemove: string;
      act(() => {
        result.current.addToast({ message: 'Keep 1' });
        toastIdToRemove = result.current.addToast({ message: 'Remove' });
        result.current.addToast({ message: 'Keep 2' });
      });

      act(() => {
        result.current.removeToast(toastIdToRemove);
      });

      expect(result.current.toasts).toHaveLength(2);
      expect(result.current.toasts.map((t) => t.message)).toEqual(['Keep 1', 'Keep 2']);
    });

    it('does nothing for non-existent id', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        result.current.addToast({ message: 'Toast' });
      });

      act(() => {
        result.current.removeToast('non-existent-id');
      });

      expect(result.current.toasts).toHaveLength(1);
    });
  });

  describe('clearToasts', () => {
    it('removes all toasts', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        result.current.addToast({ message: 'Toast 1' });
        result.current.addToast({ message: 'Toast 2' });
        result.current.addToast({ message: 'Toast 3' });
      });

      expect(result.current.toasts).toHaveLength(3);

      act(() => {
        result.current.clearToasts();
      });

      expect(result.current.toasts).toHaveLength(0);
    });

    it('does nothing on empty toasts', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        result.current.clearToasts();
      });

      expect(result.current.toasts).toEqual([]);
    });
  });

  describe('callback stability', () => {
    it('addToast is stable between renders', () => {
      const { result, rerender } = renderHook(() => useToast());

      const firstAddToast = result.current.addToast;
      rerender();
      expect(result.current.addToast).toBe(firstAddToast);
    });

    it('removeToast is stable between renders', () => {
      const { result, rerender } = renderHook(() => useToast());

      const firstRemoveToast = result.current.removeToast;
      rerender();
      expect(result.current.removeToast).toBe(firstRemoveToast);
    });

    it('clearToasts is stable between renders', () => {
      const { result, rerender } = renderHook(() => useToast());

      const firstClearToasts = result.current.clearToasts;
      rerender();
      expect(result.current.clearToasts).toBe(firstClearToasts);
    });
  });
});

describe('captureToastOrigin', () => {
  it('returns undefined for null input', () => {
    expect(captureToastOrigin(null)).toBeUndefined();
  });

  it('captures origin from MouseEvent', () => {
    const mockElement = document.createElement('button');
    mockElement.getBoundingClientRect = vi.fn().mockReturnValue({
      left: 100,
      top: 200,
      width: 80,
      height: 40,
    });

    // Create a mock MouseEvent-like object
    const mockEvent = {
      currentTarget: mockElement,
    } as unknown as React.MouseEvent;

    const origin = captureToastOrigin(mockEvent);

    expect(origin).toEqual({
      x: 140, // 100 + 80/2
      y: 220, // 200 + 40/2
    });
  });

  it('captures origin from RefObject', () => {
    const mockElement = document.createElement('div');
    mockElement.getBoundingClientRect = vi.fn().mockReturnValue({
      left: 50,
      top: 100,
      width: 200,
      height: 100,
    });

    const ref = { current: mockElement };

    const origin = captureToastOrigin(ref);

    expect(origin).toEqual({
      x: 150, // 50 + 200/2
      y: 150, // 100 + 100/2
    });
  });

  it('captures origin from direct HTMLElement', () => {
    const mockElement = document.createElement('span');
    mockElement.getBoundingClientRect = vi.fn().mockReturnValue({
      left: 0,
      top: 0,
      width: 100,
      height: 50,
    });

    const origin = captureToastOrigin(mockElement);

    expect(origin).toEqual({
      x: 50, // 0 + 100/2
      y: 25, // 0 + 50/2
    });
  });

  it('returns undefined for RefObject with null current', () => {
    const ref = { current: null };
    expect(captureToastOrigin(ref)).toBeUndefined();
  });
});
