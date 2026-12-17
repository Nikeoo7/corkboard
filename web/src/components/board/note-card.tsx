'use client';

import { useRef, type Dispatch, type PointerEvent } from 'react';
import type { BoardAction } from '@/lib/board/reducer';
import {
  NOTE_COLORS,
  NOTE_HEIGHT,
  NOTE_MAX_LENGTH,
  NOTE_WIDTH,
  type Note,
  type NoteColor,
} from '@/lib/board/types';

const PAPER: Record<NoteColor, string> = {
  yellow: 'bg-yellow-200',
  pink: 'bg-pink-200',
  blue: 'bg-sky-200',
  green: 'bg-lime-200',
  orange: 'bg-orange-200',
};

const SWATCH: Record<NoteColor, string> = {
  yellow: 'bg-yellow-400',
  pink: 'bg-pink-400',
  blue: 'bg-sky-400',
  green: 'bg-lime-500',
  orange: 'bg-orange-400',
};

const LABEL: Record<NoteColor, string> = {
  yellow: 'Yellow',
  pink: 'Pink',
  blue: 'Blue',
  green: 'Green',
  orange: 'Orange',
};

type DragStart = { pointerX: number; pointerY: number; noteX: number; noteY: number };

export function NoteCard({ note, dispatch }: { note: Note; dispatch: Dispatch<BoardAction> }) {
  const drag = useRef<DragStart | null>(null);

  // Dragging works from the top bar only, so clicking in the text never moves the note.
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId); // keep receiving moves outside the bar
    drag.current = { pointerX: e.clientX, pointerY: e.clientY, noteX: note.x, noteY: note.y };
    dispatch({ type: 'raise', id: note.id });
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    dispatch({
      type: 'move',
      id: note.id,
      x: start.noteX + e.clientX - start.pointerX,
      y: start.noteY + e.clientY - start.pointerY,
    });
  }

  function endDrag() {
    drag.current = null;
  }

  return (
    <article
      aria-label="Note"
      data-color={note.color}
      className={`absolute flex flex-col rounded-sm text-zinc-900 shadow-md ${PAPER[note.color]}`}
      style={{ left: note.x, top: note.y, width: NOTE_WIDTH, height: NOTE_HEIGHT }}
    >
      <div
        data-testid="note-handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="flex cursor-grab touch-none items-center justify-between gap-2 bg-black/10 px-2 py-1 active:cursor-grabbing"
      >
        <div role="group" aria-label="Note color" className="flex gap-1">
          {NOTE_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={LABEL[color]}
              aria-pressed={note.color === color}
              // Pressing a swatch must not start a drag.
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => dispatch({ type: 'recolor', id: note.id, color })}
              className={`h-4 w-4 rounded-full border border-black/20 ${SWATCH[color]} ${
                note.color === color
                  ? 'ring-2 ring-zinc-900 ring-offset-1 ring-offset-transparent'
                  : ''
              }`}
            />
          ))}
        </div>
        <button
          type="button"
          aria-label="Delete note"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => dispatch({ type: 'remove', id: note.id })}
          className="rounded px-1.5 text-lg leading-none text-zinc-700 hover:bg-black/10 hover:text-zinc-900"
        >
          ×
        </button>
      </div>
      <textarea
        aria-label="Note text"
        value={note.text}
        maxLength={NOTE_MAX_LENGTH}
        placeholder="Write something..."
        onChange={(e) => dispatch({ type: 'edit', id: note.id, text: e.target.value })}
        className="min-h-0 flex-1 resize-none bg-transparent p-2 text-base outline-none placeholder:text-zinc-500"
      />
    </article>
  );
}
