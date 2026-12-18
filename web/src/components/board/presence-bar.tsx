'use client';

import { NAME_MAX_LENGTH, type Peer } from '@corkboard/shared';
import { useState } from 'react';
import type { Identity } from '@/lib/board/use-presence';

const MAX_SHOWN = 6; // more people than this are summed up as "+3"

function Avatar({ name, color, label }: { name: string; color: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      style={{ backgroundColor: color }}
      className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white dark:border-zinc-900"
    >
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}

interface PresenceBarProps {
  me: Identity | null;
  peers: Peer[];
  onRename(name: string): void;
}

/** "Who's here": a circle for each person on the board, and a box to change your own name. */
export function PresenceBar({ me, peers, onRename }: PresenceBarProps) {
  // What you are typing, until you leave the box. null means "show the saved name".
  const [draft, setDraft] = useState<string | null>(null);
  const shown = peers.slice(0, MAX_SHOWN);
  const hidden = peers.length - shown.length;

  function commit() {
    if (draft !== null) onRename(draft);
    setDraft(null);
  }

  return (
    <div className="flex items-center gap-3">
      <ul aria-label="People on this board" className="flex items-center -space-x-2">
        {me && (
          <li>
            <Avatar name={me.name} color={me.color} label={`${me.name} (you)`} />
          </li>
        )}
        {shown.map((peer) => (
          <li key={peer.clientId}>
            <Avatar name={peer.name} color={peer.color} label={peer.name} />
          </li>
        ))}
        {hidden > 0 && (
          <li
            aria-label={`${hidden} more`}
            className="z-0 flex h-7 min-w-7 items-center justify-center rounded-full border-2 border-white bg-zinc-200 px-1 text-xs font-semibold text-zinc-700 dark:border-zinc-900 dark:bg-zinc-700 dark:text-zinc-200"
          >
            +{hidden}
          </li>
        )}
      </ul>
      <input
        type="text"
        aria-label="Your name"
        disabled={!me}
        maxLength={NAME_MAX_LENGTH}
        value={draft ?? me?.name ?? ''}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setDraft(null);
        }}
        className="w-36 rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
      />
    </div>
  );
}
