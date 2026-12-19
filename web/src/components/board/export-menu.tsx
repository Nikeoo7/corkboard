'use client';

import { exportFileName, exportJson, exportMarkdown, type Note } from '@corkboard/shared';
import { useCallback, useRef, useState } from 'react';
import { downloadText } from '@/lib/download';
import { useDismiss } from '@/lib/use-dismiss';

const toolbarButton =
  'rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800';

/** A button that offers the board as a file: JSON (for programs) or Markdown (for people). */
export function ExportMenu({ notes }: { notes: Note[] }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const dismiss = useCallback((by: 'escape' | 'outside') => {
    setOpen(false);
    if (by === 'escape') trigger.current?.focus();
  }, []);
  useDismiss(open, container, dismiss);

  function save(kind: 'json' | 'md') {
    const now = new Date();
    if (kind === 'json') {
      downloadText(exportFileName('json', now), 'application/json', exportJson(notes, now));
    } else {
      downloadText(exportFileName('md', now), 'text/markdown', exportMarkdown(notes, now));
    }
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={container} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls="export-panel"
        onClick={() => setOpen((value) => !value)}
        className={toolbarButton}
      >
        Export
      </button>
      {open && (
        <div
          id="export-panel"
          role="region"
          aria-label="Export this board"
          className="absolute right-0 z-50 mt-2 flex w-56 flex-col gap-2 rounded-md border border-zinc-200 bg-white p-3 shadow-lg dark:border-zinc-700 dark:bg-zinc-950"
        >
          <button type="button" onClick={() => save('md')} className={toolbarButton}>
            Download Markdown
          </button>
          <button type="button" onClick={() => save('json')} className={toolbarButton}>
            Download JSON
          </button>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            The file is made in your browser and holds the notes as they are right now.
          </p>
        </div>
      )}
    </div>
  );
}
