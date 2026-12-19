'use client';

import { NOTE_COLORS, NOTE_HEIGHT, NOTE_WIDTH, type Note, type NoteColor } from '@corkboard/shared';
import { memo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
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

/** How far the arrow keys move a note, in pixels. */
const SMALL_STEP = 10;
const BIG_STEP = 50;

type DragStart = { pointerX: number; pointerY: number; noteX: number; noteY: number };

// memo: when only a mouse pointer moves, the notes are not redrawn.
export const NoteCard = memo(function NoteCard({
  note,
  actions,
  readOnly = false,
  focusText = false,
}: {
  note: Note;
  actions: BoardActions;
  readOnly?: boolean;
  /** Put the cursor in this note's text when it appears. */
  focusText?: boolean;
}) {
  const drag = useRef<DragStart | null>(null);
  const card = useRef<HTMLElement>(null);

  // Keys that work while the note itself has the focus (Tab onto it). Keys typed in its text box
  // or on its buttons are not ours, so those are left alone.
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? BIG_STEP : SMALL_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (e.key in moves) {
      e.preventDefault();
      if (readOnly) return;
      const [dx, dy] = moves[e.key];
      actions.move(note.id, note.x + dx, note.y + dy);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (readOnly) return;
      // The note is about to vanish, and with it the keyboard focus. Park it on the board instead.
      e.currentTarget.closest('main')?.focus();
      actions.remove(note.id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.querySelector('textarea')?.focus();
    }
  }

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
      ref={card}
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label={`${LABEL[note.color]} note`}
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
              className={`h-5 w-5 rounded-full border border-black/20 ${SWATCH[color]} ${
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
        focusOnMount={focusText}
        onEscape={() => card.current?.focus()}
        onChange={(text) => actions.editText(note.id, text)}
      />
    </article>
  );
});
