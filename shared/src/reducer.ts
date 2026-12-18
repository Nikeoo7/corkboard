import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_NOTES,
  NOTE_COLORS,
  NOTE_HEIGHT,
  NOTE_MAX_LENGTH,
  NOTE_WIDTH,
  type Note,
  type NoteColor,
} from './types.js';

/**
 * The board's whole state is one list of notes. Later in the project this list is shared
 * between people, so every change is described as a small "action" that can be sent around.
 * The order of the list is the stacking order: the last note is drawn on top.
 */
export type BoardState = { notes: Note[] };

/** Actions that people (and the server) may send to each other. */
export type ClientAction =
  | { type: 'add'; note: Note }
  | { type: 'move'; id: string; x: number; y: number }
  | { type: 'edit'; id: string; text: string }
  | { type: 'recolor'; id: string; color: NoteColor }
  | { type: 'raise'; id: string }
  | { type: 'remove'; id: string };

/**
 * Every action the reducer understands. "replace" swaps the whole board for what the server
 * says it looks like. It is only ever applied locally, never accepted from the network.
 */
export type BoardAction = ClientAction | { type: 'replace'; notes: Note[] };

export const initialBoard: BoardState = { notes: [] };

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

function update(state: BoardState, id: string, change: Partial<Note>): BoardState {
  if (!state.notes.some((n) => n.id === id)) return state;
  return { notes: state.notes.map((n) => (n.id === id ? { ...n, ...change } : n)) };
}

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case 'add':
      // Ignore a second note with the same id, and stop at the limit.
      if (state.notes.length >= MAX_NOTES || state.notes.some((n) => n.id === action.note.id)) {
        return state;
      }
      return { notes: [...state.notes, action.note] };
    case 'replace':
      return { notes: action.notes };
    case 'move':
      return update(state, action.id, clampPosition(action.x, action.y));
    case 'edit':
      return update(state, action.id, { text: action.text.slice(0, NOTE_MAX_LENGTH) });
    case 'recolor':
      return update(state, action.id, { color: action.color });
    case 'raise': {
      const note = state.notes.find((n) => n.id === action.id);
      // Already on top (or missing): return the same state so React skips a re-render.
      if (!note || state.notes[state.notes.length - 1] === note) return state;
      return { notes: [...state.notes.filter((n) => n.id !== action.id), note] };
    }
    case 'remove':
      if (!state.notes.some((n) => n.id === action.id)) return state;
      return { notes: state.notes.filter((n) => n.id !== action.id) };
  }
}
