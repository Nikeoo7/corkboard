import { describe, expect, it } from 'vitest';
import {
  boardReducer,
  clampPosition,
  createNote,
  initialBoard,
  type BoardState,
} from '../src/reducer';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_NOTES,
  NOTE_HEIGHT,
  NOTE_MAX_LENGTH,
  NOTE_WIDTH,
} from '../src/types';

const a = { ...createNote(0, 'a'), x: 100, y: 100, text: 'first' };
const b = { ...createNote(1, 'b'), x: 300, y: 200, text: 'second' };
const two: BoardState = { notes: [a, b] };

describe('createNote', () => {
  it('starts empty and gets the id it is given', () => {
    const note = createNote(0, 'n1');
    expect(note).toMatchObject({ id: 'n1', text: '' });
  });

  it('staggers new notes so they do not sit exactly on top of each other', () => {
    const first = createNote(0, 'x');
    const second = createNote(1, 'y');
    expect(second.x).toBeGreaterThan(first.x);
    expect(second.y).toBeGreaterThan(first.y);
  });

  it('cycles through the colors', () => {
    expect(createNote(0, 'x').color).not.toBe(createNote(1, 'y').color);
  });

  it('creates a unique id when none is given', () => {
    expect(createNote(0).id).not.toBe(createNote(0).id);
  });
});

describe('boardReducer', () => {
  it('adds a note on top of the others', () => {
    const state = boardReducer(initialBoard, { type: 'add', note: a });
    expect(state.notes).toEqual([a]);
    expect(boardReducer(state, { type: 'add', note: b }).notes.at(-1)).toBe(b);
  });

  it('ignores a note whose id is already on the board', () => {
    expect(boardReducer(two, { type: 'add', note: { ...b, text: 'duplicate' } })).toBe(two);
  });

  it('stops adding notes at the limit', () => {
    const full: BoardState = {
      notes: Array.from({ length: MAX_NOTES }, (_, i) => createNote(i, `n${i}`)),
    };
    expect(boardReducer(full, { type: 'add', note: createNote(0, 'one-too-many') })).toBe(full);
  });

  it('replaces the whole board', () => {
    expect(boardReducer(two, { type: 'replace', notes: [b] }).notes).toEqual([b]);
  });

  it('moves only the chosen note', () => {
    const state = boardReducer(two, { type: 'move', id: 'a', x: 500, y: 400 });
    expect(state.notes[0]).toMatchObject({ x: 500, y: 400 });
    expect(state.notes[1]).toBe(b);
  });

  it('edits the text', () => {
    const state = boardReducer(two, { type: 'edit', id: 'b', text: 'changed' });
    expect(state.notes[1].text).toBe('changed');
    expect(state.notes[0].text).toBe('first');
  });

  it('cuts text that is longer than the limit', () => {
    const state = boardReducer(two, {
      type: 'edit',
      id: 'a',
      text: 'x'.repeat(NOTE_MAX_LENGTH + 50),
    });
    expect(state.notes[0].text).toHaveLength(NOTE_MAX_LENGTH);
  });

  it('changes the color', () => {
    const state = boardReducer(two, { type: 'recolor', id: 'a', color: 'green' });
    expect(state.notes[0].color).toBe('green');
  });

  it('removes a note', () => {
    expect(boardReducer(two, { type: 'remove', id: 'a' }).notes).toEqual([b]);
  });

  it('raises a note by moving it to the end of the list', () => {
    expect(boardReducer(two, { type: 'raise', id: 'a' }).notes.map((n) => n.id)).toEqual([
      'b',
      'a',
    ]);
  });

  it('returns the very same state when nothing would change', () => {
    expect(boardReducer(two, { type: 'raise', id: 'b' })).toBe(two); // already on top
    expect(boardReducer(two, { type: 'raise', id: 'nope' })).toBe(two);
    expect(boardReducer(two, { type: 'move', id: 'nope', x: 1, y: 1 })).toBe(two);
    expect(boardReducer(two, { type: 'edit', id: 'nope', text: 'x' })).toBe(two);
    expect(boardReducer(two, { type: 'recolor', id: 'nope', color: 'pink' })).toBe(two);
    expect(boardReducer(two, { type: 'remove', id: 'nope' })).toBe(two);
  });

  it('does not change the state it was given', () => {
    const before = JSON.stringify(two);
    boardReducer(two, { type: 'move', id: 'a', x: 5, y: 5 });
    boardReducer(two, { type: 'remove', id: 'a' });
    expect(JSON.stringify(two)).toBe(before);
  });
});

describe('clampPosition', () => {
  it('keeps notes inside the board', () => {
    expect(clampPosition(-50, -20)).toEqual({ x: 0, y: 0 });
    expect(clampPosition(99999, 99999)).toEqual({
      x: BOARD_WIDTH - NOTE_WIDTH,
      y: BOARD_HEIGHT - NOTE_HEIGHT,
    });
  });

  it('rounds to whole pixels', () => {
    expect(clampPosition(10.6, 20.4)).toEqual({ x: 11, y: 20 });
  });

  it('leaves valid positions alone', () => {
    expect(clampPosition(120, 340)).toEqual({ x: 120, y: 340 });
  });
});
