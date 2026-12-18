export const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'orange'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export interface Note {
  id: string;
  /** Distance from the left edge of the board, in pixels. */
  x: number;
  /** Distance from the top edge of the board, in pixels. */
  y: number;
  text: string;
  color: NoteColor;
}

// The board is a fixed-size surface that scrolls inside the page.
export const BOARD_WIDTH = 2400;
export const BOARD_HEIGHT = 1600;
export const NOTE_WIDTH = 224;
export const NOTE_HEIGHT = 208;
export const NOTE_MAX_LENGTH = 500;

/** Most notes one board can hold. Keeps a single board (and its messages) a sensible size. */
export const MAX_NOTES = 200;

/** Board ids appear in URLs, so only plain characters are allowed. */
export const BOARD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
