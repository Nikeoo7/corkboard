'use client';

import { BOARD_HEIGHT, BOARD_WIDTH, MAX_NOTES, type Note } from '@corkboard/shared';
import type { BoardActions, SyncStatus } from '@/lib/board/use-board-doc';
import { NoteCard } from './note-card';

const STATUS: Record<SyncStatus, { label: string; dot: string }> = {
  connecting: { label: 'Connecting...', dot: 'bg-zinc-400' },
  live: { label: 'Live', dot: 'bg-emerald-500' },
  offline: { label: 'Offline: your changes are kept and will sync', dot: 'bg-red-500' },
};

interface BoardViewProps {
  notes: Note[];
  status: SyncStatus;
  /** True once the board has been received from the server at least once. */
  loaded: boolean;
  canUndo: boolean;
  canRedo: boolean;
  actions: BoardActions;
}

const toolbarButton =
  'rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-40 disabled:hover:bg-transparent dark:border-zinc-700 dark:hover:bg-zinc-800';

/** Draws the board. It does not know where the board comes from: that is up to the parent. */
export function BoardView({ notes, status, loaded, canUndo, canRedo, actions }: BoardViewProps) {
  const count = notes.length;

  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h1 className="text-lg font-semibold tracking-tight">Corkboard</h1>
        <div className="flex flex-wrap items-center gap-4">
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
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!canUndo}
              onClick={actions.undo}
              className={toolbarButton}
            >
              Undo
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={actions.redo}
              className={toolbarButton}
            >
              Redo
            </button>
          </div>
          <button
            type="button"
            disabled={count >= MAX_NOTES}
            onClick={actions.add}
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
              {loaded
                ? 'The board is empty. Press "Add note" to put up the first one.'
                : 'Loading the board...'}
            </p>
          )}
          {notes.map((note) => (
            <NoteCard key={note.id} note={note} actions={actions} />
          ))}
        </div>
      </main>
    </div>
  );
}
