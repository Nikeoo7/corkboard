import { describe, expect, it } from 'vitest';
import {
  exportFileName,
  exportJson,
  exportMarkdown,
  sortForReading,
  type Note,
} from '../src/index';

const NOW = new Date('2026-12-19T10:30:00.000Z');

function note(id: string, x: number, y: number, text = id, color: Note['color'] = 'yellow'): Note {
  return { id, x, y, text, color };
}

describe('sortForReading', () => {
  it('goes top to bottom, then left to right', () => {
    const notes = [note('d', 300, 400), note('b', 300, 10), note('a', 20, 12), note('c', 20, 200)];

    expect(sortForReading(notes).map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('treats slightly different heights as one row', () => {
    const notes = [note('right', 300, 5), note('left', 20, 40)];

    expect(sortForReading(notes).map((n) => n.id)).toEqual(['left', 'right']);
  });

  it('does not change the list it was given', () => {
    const notes = [note('b', 300, 10), note('a', 20, 12)];

    sortForReading(notes);

    expect(notes.map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('gives the same order every time for notes in the same place', () => {
    const one = sortForReading([note('b', 5, 5), note('a', 5, 5)]).map((n) => n.id);
    const two = sortForReading([note('a', 5, 5), note('b', 5, 5)]).map((n) => n.id);

    expect(one).toEqual(['a', 'b']);
    expect(two).toEqual(one);
  });
});

describe('exportJson', () => {
  it('writes the app, version, time and notes', () => {
    const data = JSON.parse(exportJson([note('n1', 10, 20, 'hello', 'pink')], NOW));

    expect(data).toEqual({
      app: 'corkboard',
      version: 1,
      exportedAt: '2026-12-19T10:30:00.000Z',
      notes: [{ text: 'hello', color: 'pink', x: 10, y: 20 }],
    });
  });

  it('leaves out note ids', () => {
    expect(exportJson([note('secret-id', 0, 0, 'text only')], NOW)).not.toContain('secret-id');
  });

  it('handles an empty board and ends with a newline', () => {
    const text = exportJson([], NOW);

    expect(JSON.parse(text).notes).toEqual([]);
    expect(text.endsWith('\n')).toBe(true);
  });

  it('keeps quotes, new lines and emoji intact', () => {
    const tricky = 'He said "hi"\nline two \u{1F600}';

    expect(JSON.parse(exportJson([note('n1', 0, 0, tricky)], NOW)).notes[0].text).toBe(tricky);
  });
});

describe('exportMarkdown', () => {
  it('lists notes in reading order with their color', () => {
    const text = exportMarkdown(
      [note('b', 300, 0, 'second', 'blue'), note('a', 0, 0, 'first')],
      NOW,
    );

    expect(text).toBe(
      [
        '# Corkboard',
        '',
        'Exported 2026-12-19',
        '',
        '- [Yellow] first',
        '- [Blue] second',
        '',
      ].join('\n'),
    );
  });

  it('says so when the board is empty', () => {
    expect(exportMarkdown([], NOW)).toContain('_The board is empty._');
  });

  it('keeps an empty note in the list', () => {
    expect(exportMarkdown([note('a', 0, 0, '')], NOW)).toContain('- [Yellow] (empty)');
  });

  it('keeps a note with several lines inside one list item', () => {
    const text = exportMarkdown([note('a', 0, 0, 'one\ntwo\n\nthree')], NOW);

    expect(text).toContain('- [Yellow] one\n  two\n\n  three\n');
  });

  it('stops note text from turning into formatting', () => {
    const text = exportMarkdown([note('a', 0, 0, '# not a heading *bold* <b>x</b> [l](u)')], NOW);

    expect(text).toContain('\\# not a heading \\*bold\\* \\<b\\>x\\</b\\> \\[l\\](u)');
  });

  it('treats Windows line endings as new lines', () => {
    expect(exportMarkdown([note('a', 0, 0, 'one\r\ntwo')], NOW)).toContain('one\n  two');
  });
});

describe('exportFileName', () => {
  it('uses the date and the extension', () => {
    expect(exportFileName('json', NOW)).toBe('corkboard-2026-12-19.json');
    expect(exportFileName('md', NOW)).toBe('corkboard-2026-12-19.md');
  });
});
