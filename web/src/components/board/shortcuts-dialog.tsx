'use client';

import { useEffect, useRef } from 'react';

interface Shortcut {
  keys: string[];
  does: string;
  /** Only people who can change the board need this one. */
  editing?: boolean;
}

export const SHORTCUTS: Shortcut[] = [
  { keys: ['N'], does: 'Add a note', editing: true },
  { keys: ['?'], does: 'Show this list' },
  { keys: ['Ctrl/Cmd', 'Z'], does: 'Undo', editing: true },
  { keys: ['Ctrl/Cmd', 'Shift', 'Z'], does: 'Redo (Ctrl/Cmd + Y also works)', editing: true },
  { keys: ['Tab'], does: 'Move between notes and buttons' },
  { keys: ['Enter'], does: 'On a note: go to its text' },
  { keys: ['Arrow keys'], does: 'On a note: move it 10 pixels (hold Shift for 50)', editing: true },
  { keys: ['Delete'], does: 'On a note: delete it', editing: true },
  { keys: ['Esc'], does: 'In a note\u2019s text: go back to the note. Also closes pop-ups.' },
];

/**
 * A list of the keyboard shortcuts. It keeps the keyboard focus inside while it is open (there is
 * only one thing to focus: the Close button) and gives the focus back to where it was when it closes.
 */
export function ShortcutsDialog({ onClose, readOnly }: { onClose: () => void; readOnly: boolean }) {
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      } else if (event.key === 'Tab') {
        event.preventDefault(); // the Close button is the only stop
        closeButton.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      opener?.focus();
    };
  }, [onClose]);

  const shown = SHORTCUTS.filter((shortcut) => !(readOnly && shortcut.editing));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-950"
      >
        <h2 id="shortcuts-title" className="text-lg font-semibold">
          Keyboard shortcuts
        </h2>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {shown.map((shortcut) => (
            <div key={shortcut.does} className="contents">
              <dt className="flex flex-wrap gap-1">
                {shortcut.keys.map((key) => (
                  <kbd
                    key={key}
                    className="rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-xs dark:border-zinc-600 dark:bg-zinc-800"
                  >
                    {key}
                  </kbd>
                ))}
              </dt>
              <dd>{shortcut.does}</dd>
            </div>
          ))}
        </dl>
        <button
          ref={closeButton}
          type="button"
          onClick={onClose}
          className="mt-5 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Close
        </button>
      </div>
    </div>
  );
}
