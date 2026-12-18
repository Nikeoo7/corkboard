import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  NOTE_COLORS,
  NOTE_HEIGHT,
  NOTE_WIDTH,
  type Note,
} from './types.js';

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/** Keeps a position inside the board, so a note can never be dragged out of reach. */
export function clampPosition(x: number, y: number) {
  return {
    x: clamp(Math.round(x), 0, BOARD_WIDTH - NOTE_WIDTH),
    y: clamp(Math.round(y), 0, BOARD_HEIGHT - NOTE_HEIGHT),
  };
}

/** Builds a new note. New notes are staggered, so they do not land exactly on top of each other. */
export function createNote(existingCount: number, id: string = crypto.randomUUID()): Note {
  const step = existingCount % 8;
  return {
    id,
    ...clampPosition(48 + step * 28, 48 + step * 28),
    text: '',
    color: NOTE_COLORS[existingCount % NOTE_COLORS.length],
  };
}
