import * as Y from 'yjs';
import { clampPosition } from './geometry.js';
import { diffText } from './text-edit.js';
import { MAX_NOTES, NOTE_COLORS, NOTE_MAX_LENGTH, type Note, type NoteColor } from './types.js';

/**
 * How a board is stored inside a Yjs document (a "Y.Doc"):
 *
 *   doc
 *    └─ "notes": Y.Map   note id → note
 *                          ├─ x, y      numbers
 *                          ├─ z         number: higher is drawn on top
 *                          ├─ color     one of NOTE_COLORS
 *                          └─ text      Y.Text (merges when two people type at once)
 *
 * Every function below changes the document in one transaction. Yjs turns that into a small
 * update which is sent to everyone else, and merges updates that arrive in any order.
 */

type NoteMap = Y.Map<unknown>;

export function notesMap(doc: Y.Doc): Y.Map<NoteMap> {
  return doc.getMap<NoteMap>('notes');
}

const isColor = (value: unknown): value is NoteColor =>
  typeof value === 'string' && (NOTE_COLORS as readonly string[]).includes(value);

const toNumber = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/** The highest "z" among all notes except `exceptId`, or 0 when there are none. */
function topZ(map: Y.Map<NoteMap>, exceptId?: string) {
  let top = 0;
  map.forEach((note, id) => {
    if (id !== exceptId && note instanceof Y.Map) top = Math.max(top, toNumber(note.get('z'), 0));
  });
  return top;
}

/**
 * Reads the whole board as plain objects, lowest note first. Data from other people is never
 * trusted: anything missing or of the wrong type is replaced by a safe default.
 */
export function readNotes(doc: Y.Doc): Note[] {
  const found: Array<{ z: number; note: Note }> = [];
  notesMap(doc).forEach((entry, id) => {
    if (!(entry instanceof Y.Map)) return;
    const text = entry.get('text');
    const color = entry.get('color');
    found.push({
      z: toNumber(entry.get('z'), 0),
      note: {
        id,
        ...clampPosition(toNumber(entry.get('x'), 0), toNumber(entry.get('y'), 0)),
        text: text instanceof Y.Text ? text.toString() : '',
        color: isColor(color) ? color : 'yellow',
      },
    });
  });
  // Same "z" can happen when two people add a note at once: the id breaks the tie, the same way for everyone.
  found.sort((a, b) => a.z - b.z || (a.note.id < b.note.id ? -1 : 1));
  return found.map((item) => item.note);
}

/** Adds a note on top. Returns false when the id exists already or the board is full. */
export function addNote(doc: Y.Doc, note: Note): boolean {
  const map = notesMap(doc);
  if (map.has(note.id) || map.size >= MAX_NOTES) return false;

  doc.transact(() => {
    const entry: NoteMap = new Y.Map<unknown>();
    const { x, y } = clampPosition(note.x, note.y);
    entry.set('x', x);
    entry.set('y', y);
    entry.set('z', topZ(map) + 1);
    entry.set('color', note.color);
    entry.set('text', new Y.Text(note.text.slice(0, NOTE_MAX_LENGTH)));
    map.set(note.id, entry);
  });
  return true;
}

export function moveNote(doc: Y.Doc, id: string, x: number, y: number) {
  const entry = notesMap(doc).get(id);
  if (!entry) return;
  const next = clampPosition(x, y);
  if (entry.get('x') === next.x && entry.get('y') === next.y) return;
  doc.transact(() => {
    entry.set('x', next.x);
    entry.set('y', next.y);
  });
}

/**
 * Sets a note's text. Instead of replacing the whole text, it works out the small insert and
 * delete that makes the difference, so two people typing in different places both keep their words.
 */
export function editNoteText(doc: Y.Doc, id: string, text: string) {
  const ytext = notesMap(doc).get(id)?.get('text');
  if (!(ytext instanceof Y.Text)) return;

  const edit = diffText(ytext.toString(), text.slice(0, NOTE_MAX_LENGTH));
  if (edit.deleteCount === 0 && edit.insert === '') return;

  doc.transact(() => {
    if (edit.deleteCount > 0) ytext.delete(edit.index, edit.deleteCount);
    if (edit.insert !== '') ytext.insert(edit.index, edit.insert);
  });
}

export function recolorNote(doc: Y.Doc, id: string, color: NoteColor) {
  const entry = notesMap(doc).get(id);
  if (!entry || entry.get('color') === color) return;
  doc.transact(() => entry.set('color', color));
}

/** Brings a note to the front. Does nothing if it is there already. */
export function raiseNote(doc: Y.Doc, id: string) {
  const map = notesMap(doc);
  const entry = map.get(id);
  if (!entry) return;
  const others = topZ(map, id);
  if (toNumber(entry.get('z'), 0) > others) return;
  doc.transact(() => entry.set('z', others + 1));
}

export function removeNote(doc: Y.Doc, id: string) {
  const map = notesMap(doc);
  if (!map.has(id)) return;
  doc.transact(() => map.delete(id));
}
