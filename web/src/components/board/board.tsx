'use client';

import { useReducer } from 'react';
import { boardReducer, createNote, initialBoard } from '@/lib/board/reducer';
import { BOARD_HEIGHT, BOARD_WIDTH } from '@/lib/board/types';
import { NoteCard } from './note-card';

export function Board() {
  const [board, dispatch] = useReducer(boardReducer, initialBoard);
  const count = board.notes.length;

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h1 className="text-lg font-semibold tracking-tight">Corkboard</h1>
        <div className="flex items-center gap-4">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {count} {count === 1 ? 'note' : 'notes'}
          </p>
          <button
            type="button"
            onClick={() => dispatch({ type: 'add', note: createNote(count) })}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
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
