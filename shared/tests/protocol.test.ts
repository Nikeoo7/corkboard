import { describe, expect, it } from 'vitest';
import { BOARD_ID_PATTERN, clientMessageSchema, serverMessageSchema } from '../src/protocol';
import { createNote } from '../src/reducer';
import { NOTE_MAX_LENGTH } from '../src/types';

const note = createNote(0, 'n1');

describe('clientMessageSchema', () => {
  it('accepts every kind of board action', () => {
    const actions = [
      { type: 'add', note },
      { type: 'move', id: 'n1', x: 10, y: 20 },
      { type: 'edit', id: 'n1', text: 'hi' },
      { type: 'recolor', id: 'n1', color: 'pink' },
      { type: 'raise', id: 'n1' },
      { type: 'remove', id: 'n1' },
    ];
    for (const action of actions) {
      expect(clientMessageSchema.safeParse({ type: 'action', action }).success).toBe(true);
    }
  });

  it('refuses "replace": a client may never swap the whole board', () => {
    const message = { type: 'action', action: { type: 'replace', notes: [] } };
    expect(clientMessageSchema.safeParse(message).success).toBe(false);
  });

  it('refuses wrong shapes', () => {
    const bad = [
      null,
      'hello',
      { type: 'action' },
      { type: 'action', action: { type: 'move', id: 'n1', x: '10', y: 5 } },
      { type: 'action', action: { type: 'recolor', id: 'n1', color: 'purple' } },
      { type: 'action', action: { type: 'edit', id: 'n1', text: 'x'.repeat(NOTE_MAX_LENGTH + 1) } },
      { type: 'action', action: { type: 'remove', id: '' } },
      { type: 'something-else' },
    ];
    for (const message of bad) {
      expect(clientMessageSchema.safeParse(message).success).toBe(false);
    }
  });
});

describe('serverMessageSchema', () => {
  it('accepts a snapshot and an action', () => {
    expect(serverMessageSchema.safeParse({ type: 'snapshot', notes: [note] }).success).toBe(true);
    expect(
      serverMessageSchema.safeParse({ type: 'action', action: { type: 'raise', id: 'n1' } })
        .success,
    ).toBe(true);
  });

  it('refuses a snapshot with a broken note', () => {
    expect(serverMessageSchema.safeParse({ type: 'snapshot', notes: [{ id: 'n1' }] }).success).toBe(
      false,
    );
  });
});

describe('BOARD_ID_PATTERN', () => {
  it('allows plain ids and refuses anything else', () => {
    expect(BOARD_ID_PATTERN.test('demo')).toBe(true);
    expect(BOARD_ID_PATTERN.test('my-board_01')).toBe(true);
    for (const bad of ['', 'a b', '../etc', 'x'.repeat(65), 'a/b', 'a?b']) {
      expect(BOARD_ID_PATTERN.test(bad)).toBe(false);
    }
  });
});
