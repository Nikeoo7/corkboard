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

/**
 * A board is opened with a "key" that appears in the link. Keys are 16 random bytes written in
 * URL-safe characters (22 of them), so they cannot be guessed. Whoever has the key has the access.
 */
export const BOARD_KEY_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** What a link allows: "edit" can change the board, "view" can only look. */
export type BoardMode = 'edit' | 'view';

/** The server's answer to "what does this link allow?". */
export interface BoardAccessInfo {
  mode: BoardMode;
  /** The key of the matching view-only link. Only sent to people who hold the edit link. */
  viewKey?: string;
}

/** The server's answer to "create a board": the two links' keys. */
export interface CreatedBoard {
  editKey: string;
  viewKey: string;
}
