import { BOARD_HEIGHT, BOARD_WIDTH } from './types.js';

/**
 * The colors a person can have. It is a fixed list on purpose: the color is used in the page's
 * styles, so we only ever accept a value from this list, never whatever another browser sends.
 * All of them keep white text readable.
 */
export const PRESENCE_COLORS = [
  '#dc2626', // red
  '#b45309', // amber
  '#15803d', // green
  '#0e7490', // cyan
  '#2563eb', // blue
  '#7c3aed', // violet
  '#c026d3', // fuchsia
  '#475569', // slate
] as const;
export type PresenceColor = (typeof PRESENCE_COLORS)[number];

export const NAME_MAX_LENGTH = 24;

/** Where a person's mouse is, in board coordinates (so it means the same thing on every screen). */
export interface Cursor {
  x: number;
  y: number;
}

/** What each person tells the others about themselves. It is temporary and is never saved. */
export interface PresenceState {
  name: string;
  color: PresenceColor;
  /** null while the mouse is not over the board. */
  cursor: Cursor | null;
}

/** Another person on the board. `clientId` is Yjs's number for their browser. */
export interface Peer extends PresenceState {
  clientId: number;
}

export function isPresenceColor(value: unknown): value is PresenceColor {
  return PRESENCE_COLORS.some((color) => color === value);
}

// Control characters, zero-width characters and the characters that flip the writing direction.
// None of them show up as visible letters, so they could only be used to fake or hide a name.
const INVISIBLE = /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;

/** Makes a display name safe to show: no invisible characters, single spaces, a sensible length. */
export function cleanName(raw: string): string {
  const cleaned = raw.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  // Array.from counts whole characters, so an emoji is never cut in half.
  return Array.from(cleaned).slice(0, NAME_MAX_LENGTH).join('').trim();
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function sanitizeCursor(raw: unknown): Cursor | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { x, y } = raw as Record<string, unknown>;
  if (typeof x !== 'number' || typeof y !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: clamp(x, 0, BOARD_WIDTH), y: clamp(y, 0, BOARD_HEIGHT) };
}

/**
 * Turns whatever another browser sent into a safe PresenceState, or null if it is unusable.
 * The server passes these messages along without looking inside, so this is where they are checked.
 */
export function sanitizePresence(raw: unknown): PresenceState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { name, color, cursor } = raw as Record<string, unknown>;
  if (typeof name !== 'string') return null;

  const cleaned = cleanName(name);
  if (cleaned === '') return null;

  return {
    name: cleaned,
    color: isPresenceColor(color) ? color : PRESENCE_COLORS[0],
    cursor: sanitizeCursor(cursor),
  };
}
