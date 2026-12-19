'use client';

import { useCallback, useRef, useState } from 'react';
import { useDismiss } from '@/lib/use-dismiss';

/** The two keys a board owner can hand out. */
export interface ShareKeys {
  editKey: string;
  viewKey: string;
}

const toolbarButton =
  'rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800';

function LinkRow({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard permission: the link is still in the box to copy by hand.
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium">
        {label}
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2 py-1 text-sm font-normal dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      <button type="button" onClick={copy} className={`${toolbarButton} self-start`}>
        {copied ? 'Copied!' : `Copy ${label.toLowerCase()}`}
      </button>
    </div>
  );
}

/** A button that opens a small panel with the edit link and the view-only link. */
export function ShareMenu({ editKey, viewKey }: ShareKeys) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dismiss = useCallback((by: 'escape' | 'outside') => {
    setOpen(false);
    if (by === 'escape') trigger.current?.focus();
  }, []);
  useDismiss(open, container, dismiss);
  const origin = window.location.origin;

  return (
    <div ref={container} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls="share-panel"
        onClick={() => setOpen((value) => !value)}
        className={toolbarButton}
      >
        Share
      </button>
      {open && (
        <div
          id="share-panel"
          role="region"
          aria-label="Share this board"
          className="absolute right-0 z-50 mt-2 flex w-80 flex-col gap-4 rounded-md border border-zinc-200 bg-white p-4 shadow-lg dark:border-zinc-700 dark:bg-zinc-950"
        >
          <LinkRow label="Edit link" url={`${origin}/b/${editKey}`} />
          <LinkRow label="View-only link" url={`${origin}/b/${viewKey}`} />
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Anyone with a link can open the board, so only share it with people you trust. Keep the
            edit link private: it is the only way back in to change the board, and there is no
            sign-in to recover it.
          </p>
        </div>
      )}
    </div>
  );
}
