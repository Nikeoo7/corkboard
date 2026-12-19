import { useEffect } from 'react';

/** True when the key press is going into a place where people type, so letters must not be shortcuts. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

interface Shortcuts {
  /** Press N. Leave out when the person cannot add notes (view-only, or the board is full). */
  onAdd?: () => void;
  /** Press ?. */
  onHelp: () => void;
  /** Turn all shortcuts off, for example while a dialog is open. */
  disabled?: boolean;
}

/**
 * Single-key shortcuts for the whole page. They never fire while typing, and never with Ctrl, Cmd
 * or Alt held (those belong to the browser and to undo/redo).
 */
export function useShortcuts({ onAdd, onHelp, disabled = false }: Shortcuts) {
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.key === '?') {
        event.preventDefault();
        onHelp();
      } else if ((event.key === 'n' || event.key === 'N') && onAdd) {
        event.preventDefault();
        onAdd();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, onAdd, onHelp]);
}
