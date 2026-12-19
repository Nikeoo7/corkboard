import { useEffect, type RefObject } from 'react';

/**
 * Closes a pop-up when Escape is pressed or when the mouse is pressed outside it.
 * `by` tells the caller which one, because after Escape the focus should go back to the button
 * that opened the pop-up, while after a click elsewhere it should stay where the click went.
 */
export function useDismiss(
  open: boolean,
  container: RefObject<HTMLElement | null>,
  onDismiss: (by: 'escape' | 'outside') => void,
) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss('escape');
    };
    const onPointerDown = (event: PointerEvent) => {
      if (container.current && !container.current.contains(event.target as Node)) {
        onDismiss('outside');
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, container, onDismiss]);
}
