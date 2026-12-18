'use client';

import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_NOTES,
  createNote,
  type BoardState,
  type ClientAction,
} from '@corkboard/shared';
import type { SyncStatus } from '@/lib/board/use-board-sync';
import { NoteCard } from './note-card';

const STATUS: Record<SyncStatus, { label: string; dot: string }> = {
  connecting: { label: 'Connecting...', dot: 'bg-zinc-400' },
  live: { label: 'Live', dot: 'bg-emerald-500' },
  offline: { label: 'Offline, trying again...', dot: 'bg-red-500' },
};

interface BoardViewProps {
  board: BoardState;
  status: SyncStatus;
  dispatch: (action: ClientAction) => void;
}

/** Draws the board. It does not know where the board comes from: that is up to the parent. */
export function BoardView({ board, status, dispatch }: BoardViewProps) {
  const count = board.notes.length;

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h1 className="text-lg font-semibold tracking-tight">Corkboard</h1>
        <div className="flex items-center gap-4">
          <p
            role="status"
            className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <span className={`h-2.5 w-2.5 rounded-full ${STATUS[status].dot}`} aria-hidden="true" />
            {STATUS[status].label}
          </p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {count} {count === 1 ? 'note' : 'notes'}
          </p>
          <button
            type="button"
            disabled={count >= MAX_NOTES}
            onClick={() => dispatch({ type: 'add', note: createNote(count) })}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Add note
          </button>
        </div>
      </header>

      <main className="relative flex-1 overflow-auto bg-amber-50 dark:bg-zinc-900">
        <div className="relative" style={{ width: BOARD_WIDTH, height: BOARD_HEIGHT }}>
          {count === 0 && (
            <p className="absolute left-8 top-8 text-zinc-500">
              The board is empty. Press &quot;Add note&quot; to put up the first one.
            </p>
          )}
          {board.notes.map((note) => (
            <NoteCard key={note.id} note={note} dispatch={dispatch} />
          ))}
        </div>
      </main>
    </div>
  );
}
