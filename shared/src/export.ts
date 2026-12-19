import type { Note, NoteColor } from './types.js';

/** The notes in reading order: top to bottom, and left to right within the same row. */
export function sortForReading(notes: Note[]): Note[] {
  const ROW = 60; // notes whose tops are within this many pixels count as one row
  return [...notes].sort((a, b) => {
    const rowA = Math.floor(a.y / ROW);
    const rowB = Math.floor(b.y / ROW);
    return rowA - rowB || a.x - b.x || a.y - b.y || a.id.localeCompare(b.id);
  });
}

/** A saved copy of a board that can be read back later. `version` lets future changes stay readable. */
export interface BoardExport {
  app: 'corkboard';
  version: 1;
  exportedAt: string;
  notes: Array<Pick<Note, 'text' | 'color' | 'x' | 'y'>>;
}

/**
 * The board as JSON text. Note ids are left out on purpose: they mean nothing outside this board.
 * The time is passed in (instead of read here) so the same input always gives the same output.
 */
export function exportJson(notes: Note[], exportedAt: Date): string {
  const data: BoardExport = {
    app: 'corkboard',
    version: 1,
    exportedAt: exportedAt.toISOString(),
    notes: sortForReading(notes).map(({ text, color, x, y }) => ({ text, color, x, y })),
  };
  return JSON.stringify(data, null, 2) + '\n';
}

const COLOR_NAME: Record<NoteColor, string> = {
  yellow: 'Yellow',
  pink: 'Pink',
  blue: 'Blue',
  green: 'Green',
  orange: 'Orange',
};

/** Keeps note text from being read as Markdown formatting, and keeps each note inside its own item. */
function markdownText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\\`*_{}[\]<>#|~]/g, (character) => `\\${character}`)
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n');
}

/**
 * The board as a Markdown list in reading order, one item per note, with the color in brackets.
 * Empty notes are kept (as "(empty)") so the count matches what was on the board.
 */
export function exportMarkdown(notes: Note[], exportedAt: Date): string {
  const lines = ['# Corkboard', '', `Exported ${exportedAt.toISOString().slice(0, 10)}`, ''];
  const sorted = sortForReading(notes);
  if (sorted.length === 0) {
    lines.push('_The board is empty._');
  } else {
    for (const note of sorted) {
      const [first, ...rest] = markdownText(note.text).split('\n');
      const label = `[${COLOR_NAME[note.color]}]`;
      lines.push(`- ${label} ${first === '' && rest.length === 0 ? '(empty)' : first}`);
      for (const line of rest) lines.push(line === '' ? '' : `  ${line}`);
    }
  }
  return lines.join('\n') + '\n';
}

/** A safe file name such as `corkboard-2026-12-19.json`. */
export function exportFileName(extension: 'json' | 'md', date: Date): string {
  return `corkboard-${date.toISOString().slice(0, 10)}.${extension}`;
}
