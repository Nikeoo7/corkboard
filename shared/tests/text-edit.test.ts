import { describe, expect, it } from 'vitest';
import { diffText, transformIndex, type TextEdit } from '../src/text-edit';

/** True when the text has no half-emoji (a lone surrogate) in it. */
const wellFormed = (text: string) =>
  !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(text);

/** Applies an edit to a string, so tests can check the result. */
function apply(text: string, edit: TextEdit) {
  return text.slice(0, edit.index) + edit.insert + text.slice(edit.index + edit.deleteCount);
}

describe('diffText', () => {
  it.each([
    ['', 'hello'],
    ['hello', ''],
    ['hello', 'hello'],
    ['hello', 'hello world'],
    ['hello world', 'world'],
    ['hello', 'help'],
    ['abc', 'axc'],
    ['aaa', 'aaaa'],
    ['aaaa', 'aaa'],
    ['one two three', 'one 2 three'],
    ['line1\nline2', 'line1\nnew\nline2'],
  ])('turns %j into %j with one edit', (before, after) => {
    expect(apply(before, diffText(before, after))).toBe(after);
  });

  it('finds the smallest edit', () => {
    expect(diffText('hello', 'help')).toEqual({ index: 3, deleteCount: 2, insert: 'p' });
    expect(diffText('abc', 'abXc')).toEqual({ index: 2, deleteCount: 0, insert: 'X' });
  });

  it('reports no change as an empty edit', () => {
    expect(diffText('same', 'same')).toMatchObject({ deleteCount: 0, insert: '' });
  });

  it('never splits an emoji in half', () => {
    // Both emojis start with the same first half, so a naive diff would cut between the halves.
    const cases: Array<[string, string]> = [
      ['a😀b', 'a😁b'],
      ['😀', '😁'],
      ['x😀', 'x'],
      ['😀😀', '😀'],
    ];
    for (const [before, after] of cases) {
      const edit = diffText(before, after);
      expect(apply(before, edit)).toBe(after);
      expect(wellFormed(edit.insert)).toBe(true);
      expect(wellFormed(before.slice(edit.index, edit.index + edit.deleteCount))).toBe(true);
    }
  });
});

describe('transformIndex', () => {
  const insertAt3: TextEdit = { index: 3, deleteCount: 0, insert: 'XY' };
  const delete2At3: TextEdit = { index: 3, deleteCount: 2, insert: '' };
  const replace: TextEdit = { index: 3, deleteCount: 4, insert: 'Z' };

  it('leaves positions before the edit alone', () => {
    expect(transformIndex(0, insertAt3)).toBe(0);
    expect(transformIndex(3, insertAt3)).toBe(3);
    expect(transformIndex(2, delete2At3)).toBe(2);
  });

  it('shifts positions after the edit', () => {
    expect(transformIndex(5, insertAt3)).toBe(7); // two characters were added before it
    expect(transformIndex(9, delete2At3)).toBe(7); // two characters were removed before it
    expect(transformIndex(10, replace)).toBe(7); // 4 removed, 1 added
  });

  it('moves a position inside removed text to the end of the replacement', () => {
    expect(transformIndex(4, delete2At3)).toBe(3);
    expect(transformIndex(5, replace)).toBe(4);
  });

  it('keeps a cursor on the same letter when someone types before it', () => {
    const before = 'hello world';
    const after = 'Oh, hello world';
    const edit = diffText(before, after);
    const cursor = before.indexOf('world');
    expect(after.slice(transformIndex(cursor, edit))).toBe('world');
  });
});
