import { describe, expect, it } from 'vitest';
import { describeChanges, type BoardSnapshot } from './announce';

const person = (clientId: number, name: string) => ({ clientId, name });
const board = (count: number, ...peers: Array<[number, string]>): BoardSnapshot => ({
  count,
  peers: peers.map(([id, name]) => person(id, name)),
});

describe('describeChanges', () => {
  it('says nothing when nothing changed', () => {
    expect(describeChanges(board(2, [1, 'Ada']), board(2, [1, 'Ada']))).toBe('');
  });

  it('names people who joined', () => {
    expect(describeChanges(board(0), board(0, [1, 'Ada'], [2, 'Bob']))).toBe('Ada, Bob joined.');
  });

  it('names people who left', () => {
    expect(describeChanges(board(0, [1, 'Ada']), board(0))).toBe('Ada left.');
  });

  it('says nothing about a rename', () => {
    expect(describeChanges(board(0, [1, 'Ada']), board(0, [1, 'Ada Lovelace']))).toBe('');
  });

  it('says a note was added, with the new count', () => {
    expect(describeChanges(board(0), board(1))).toBe('Note added. 1 note.');
    expect(describeChanges(board(1), board(3))).toBe('Note added. 3 notes.');
  });

  it('says a note was deleted, with the new count', () => {
    expect(describeChanges(board(3), board(2))).toBe('Note deleted. 2 notes.');
  });

  it('puts people first and notes second when both changed', () => {
    expect(describeChanges(board(1), board(2, [1, 'Ada']))).toBe(
      'Ada joined. Note added. 2 notes.',
    );
  });
});
