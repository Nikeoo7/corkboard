/**
 * Describes one change to a piece of text: "at this position, remove this many characters
 * and put this text in their place". Used in two places:
 *  - to turn "the textarea now says X" into the small insert/delete that Yjs needs, and
 *  - to move a person's cursor when somebody else edits the same note.
 */
export interface TextEdit {
  index: number;
  deleteCount: number;
  insert: string;
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** Finds the smallest single edit that turns `before` into `after`. */
export function diffText(before: string, after: string): TextEdit {
  const shortest = Math.min(before.length, after.length);

  let start = 0;
  while (start < shortest && before[start] === after[start]) start++;
  // Never split an emoji (two UTF-16 units) down the middle.
  if (start > 0 && isHighSurrogate(before.charCodeAt(start - 1))) start--;

  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (beforeEnd > start && afterEnd > start && before[beforeEnd - 1] === after[afterEnd - 1]) {
    beforeEnd--;
    afterEnd--;
  }
  if (beforeEnd < before.length && isLowSurrogate(before.charCodeAt(beforeEnd))) {
    beforeEnd++;
    afterEnd++;
  }

  return { index: start, deleteCount: beforeEnd - start, insert: after.slice(start, afterEnd) };
}

/** Where a position in the old text ends up after the edit has been applied. */
export function transformIndex(index: number, edit: TextEdit): number {
  if (index <= edit.index) return index; // before the edit (or right at its start): unchanged
  if (index >= edit.index + edit.deleteCount) {
    return index - edit.deleteCount + edit.insert.length; // after the edit: shifted
  }
  return edit.index + edit.insert.length; // inside text that was replaced: end of the new text
}
