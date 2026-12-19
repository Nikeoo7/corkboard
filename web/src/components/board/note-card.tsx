'use client';

import { NOTE_COLORS, NOTE_HEIGHT, NOTE_WIDTH, type Note, type NoteColor } from '@corkboard/shared';
import { memo, useRef, type PointerEvent } from 'react';
import type { BoardActions } from '@/lib/board/use-board-doc';
import { NoteTextarea } from './note-textarea';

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

// memo: when only a mouse pointer moves, the notes are not redrawn.
export const NoteCard = memo(function NoteCard({
  note,
  actions,
  readOnly = false,
}: {
  note: Note;
  actions: BoardActions;
  readOnly?: boolean;
}) {
  const drag = useRef<DragStart | null>(null);

  // Dragging works from the top bar only, so clicking in the text never moves the note.
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (readOnly || e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId); // keep receiving moves outside the bar
    drag.current = { pointerX: e.clientX, pointerY: e.clientY, noteX: note.x, noteY: note.y };
    actions.raise(note.id);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    actions.move(
      note.id,
      start.noteX + e.clientX - start.pointerX,
      start.noteY + e.clientY - start.pointerY,
    );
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
        className={`flex touch-none items-center justify-between gap-2 bg-black/10 px-2 py-1 ${
          readOnly ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div role="group" aria-label="Note color" className="flex gap-1">
          {NOTE_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={LABEL[color]}
              aria-pressed={note.color === color}
              disabled={readOnly}
              // Pressing a swatch must not start a drag.
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => actions.recolor(note.id, color)}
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
          disabled={readOnly}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => actions.remove(note.id)}
          className="rounded px-1.5 text-lg leading-none text-zinc-700 hover:bg-black/10 hover:text-zinc-900"
        >
          ×
        </button>
      </div>
      <NoteTextarea
        value={note.text}
        readOnly={readOnly}
        onChange={(text) => actions.editText(note.id, text)}
      />
    </article>
  );
});
