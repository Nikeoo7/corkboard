import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addNote,
  editNoteText,
  moveNote,
  notesMap,
  raiseNote,
  readNotes,
  recolorNote,
  removeNote,
} from '../src/board-doc';
import { createNote } from '../src/geometry';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_NOTES,
  NOTE_HEIGHT,
  NOTE_MAX_LENGTH,
  NOTE_WIDTH,
} from '../src/types';

const note = (id: string) => createNote(0, id);
const ids = (doc: Y.Doc) => readNotes(doc).map((n) => n.id);

/** Two people connected: everything one does reaches the other. */
function connect(a: Y.Doc, b: Y.Doc) {
  a.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin !== 'from-b') Y.applyUpdate(b, update, 'from-a');
  });
  b.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin !== 'from-a') Y.applyUpdate(a, update, 'from-b');
  });
}

/** After being apart, two people meet and swap everything the other is missing. */
function reconcile(a: Y.Doc, b: Y.Doc) {
  const updateForB = Y.encodeStateAsUpdate(a, Y.encodeStateVector(b));
  const updateForA = Y.encodeStateAsUpdate(b, Y.encodeStateVector(a));
  Y.applyUpdate(b, updateForB, 'sync');
  Y.applyUpdate(a, updateForA, 'sync');
}

describe('changing a board', () => {
  it('adds notes and reads them back', () => {
    const doc = new Y.Doc();
    expect(addNote(doc, { ...note('a'), x: 100, y: 120, text: 'hello', color: 'pink' })).toBe(true);

    expect(readNotes(doc)).toEqual([{ id: 'a', x: 100, y: 120, text: 'hello', color: 'pink' }]);
  });

  it('ignores a note whose id is already used', () => {
    const doc = new Y.Doc();
    addNote(doc, { ...note('a'), text: 'first' });

    expect(addNote(doc, { ...note('a'), text: 'second' })).toBe(false);
    expect(readNotes(doc)[0].text).toBe('first');
  });

  it('stops at the note limit', () => {
    const doc = new Y.Doc();
    for (let i = 0; i < MAX_NOTES; i++) addNote(doc, note(`n${i}`));

    expect(addNote(doc, note('one-too-many'))).toBe(false);
    expect(readNotes(doc)).toHaveLength(MAX_NOTES);
  });

  it('keeps notes inside the board', () => {
    const doc = new Y.Doc();
    addNote(doc, note('a'));

    moveNote(doc, 'a', -50, 999999);
    expect(readNotes(doc)[0]).toMatchObject({ x: 0, y: BOARD_HEIGHT - NOTE_HEIGHT });

    moveNote(doc, 'a', 999999, -50);
    expect(readNotes(doc)[0]).toMatchObject({ x: BOARD_WIDTH - NOTE_WIDTH, y: 0 });
  });

  it('edits text, recolors and removes', () => {
    const doc = new Y.Doc();
    addNote(doc, note('a'));
    addNote(doc, note('b'));

    editNoteText(doc, 'a', 'hello');
    editNoteText(doc, 'a', 'hello world');
    recolorNote(doc, 'b', 'green');

    expect(readNotes(doc).find((n) => n.id === 'a')?.text).toBe('hello world');
    expect(readNotes(doc).find((n) => n.id === 'b')?.color).toBe('green');

    removeNote(doc, 'a');
    expect(ids(doc)).toEqual(['b']);
  });

  it('cuts text at the length limit', () => {
    const doc = new Y.Doc();
    addNote(doc, note('a'));
    editNoteText(doc, 'a', 'x'.repeat(NOTE_MAX_LENGTH + 100));
    expect(readNotes(doc)[0].text).toHaveLength(NOTE_MAX_LENGTH);
  });

  it('brings a raised note to the front, and new notes start on top', () => {
    const doc = new Y.Doc();
    addNote(doc, note('a'));
    addNote(doc, note('b'));
    addNote(doc, note('c'));
    expect(ids(doc)).toEqual(['a', 'b', 'c']);

    raiseNote(doc, 'a');
    expect(ids(doc)).toEqual(['b', 'c', 'a']);
  });

  it('does nothing, and sends nothing, when a change changes nothing', () => {
    const doc = new Y.Doc();
    addNote(doc, note('a'));
    addNote(doc, note('b'));
    let updates = 0;
    doc.on('update', () => updates++);

    raiseNote(doc, 'b'); // already on top
    moveNote(doc, 'a', note('a').x, note('a').y); // same place
    recolorNote(doc, 'a', note('a').color);
    editNoteText(doc, 'a', '');
    removeNote(doc, 'missing');
    moveNote(doc, 'missing', 1, 1);

    expect(updates).toBe(0);
  });
});

describe('two people at once (the cases plain WebSockets got wrong)', () => {
  it('both keep their words when editing the same note at the same time', () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    addNote(alice, note('n1'));
    reconcile(alice, bob);

    // Neither has heard about the other's edit yet.
    editNoteText(alice, 'n1', 'Alice was here');
    editNoteText(bob, 'n1', 'Bob was here');
    reconcile(alice, bob);

    const aliceText = readNotes(alice)[0].text;
    const bobText = readNotes(bob)[0].text;
    expect(aliceText).toBe(bobText); // everyone agrees...
    expect(aliceText).toContain('Alice was here'); // ...and nobody's typing was lost
    expect(aliceText).toContain('Bob was here');
  });

  it('merges typing at different places in the same text', () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    addNote(alice, { ...note('n1'), text: 'the cat sat' });
    reconcile(alice, bob);

    editNoteText(alice, 'n1', 'the big cat sat'); // Alice adds a word in the middle
    editNoteText(bob, 'n1', 'the cat sat down'); // Bob adds a word at the end
    reconcile(alice, bob);

    expect(readNotes(alice)[0].text).toBe('the big cat sat down');
    expect(readNotes(bob)[0].text).toBe('the big cat sat down');
  });

  it('applies different changes to the same note together', () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    addNote(alice, note('n1'));
    reconcile(alice, bob);

    moveNote(alice, 'n1', 400, 300);
    recolorNote(bob, 'n1', 'blue');
    reconcile(alice, bob);

    for (const doc of [alice, bob]) {
      expect(readNotes(doc)[0]).toMatchObject({ x: 400, y: 300, color: 'blue' });
    }
  });

  it('picks the same winner for everyone when both move the same note', () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    addNote(alice, note('n1'));
    reconcile(alice, bob);

    moveNote(alice, 'n1', 100, 100);
    moveNote(bob, 'n1', 700, 500);
    reconcile(alice, bob);

    expect(readNotes(alice)).toEqual(readNotes(bob));
  });

  it('reaches the same board whatever order the updates arrive in', () => {
    const source = new Y.Doc();
    const updates: Uint8Array[] = [];
    source.on('update', (update: Uint8Array) => updates.push(update));
    addNote(source, note('a'));
    addNote(source, note('b'));
    editNoteText(source, 'a', 'hello');
    moveNote(source, 'b', 500, 400);
    removeNote(source, 'a');
    recolorNote(source, 'b', 'orange');

    const forwards = new Y.Doc();
    const backwards = new Y.Doc();
    for (const update of updates) Y.applyUpdate(forwards, update);
    for (const update of [...updates].reverse()) Y.applyUpdate(backwards, update);

    expect(readNotes(forwards)).toEqual(readNotes(source));
    expect(readNotes(backwards)).toEqual(readNotes(source));
  });

  it('keeps everything done while offline, from both sides', () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    addNote(alice, note('shared'));
    reconcile(alice, bob);

    // Both lose the connection and keep working.
    addNote(alice, note('from-alice'));
    editNoteText(alice, 'shared', 'Alice, offline');
    addNote(bob, note('from-bob'));
    moveNote(bob, 'shared', 600, 600);

    reconcile(alice, bob); // the connection comes back

    expect(ids(alice).sort()).toEqual(['from-alice', 'from-bob', 'shared']);
    expect(readNotes(alice)).toEqual(readNotes(bob));
    expect(readNotes(alice).find((n) => n.id === 'shared')).toMatchObject({
      text: 'Alice, offline',
      x: 600,
      y: 600,
    });
  });

  it('lets a delete win over a simultaneous edit, for everyone', () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    addNote(alice, note('n1'));
    reconcile(alice, bob);

    removeNote(alice, 'n1');
    editNoteText(bob, 'n1', 'too late');
    reconcile(alice, bob);

    expect(readNotes(alice)).toEqual([]);
    expect(readNotes(bob)).toEqual([]);
  });

  it('stays in step while both are connected', () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    connect(alice, bob);

    addNote(alice, note('n1'));
    editNoteText(bob, 'n1', 'hi');
    moveNote(alice, 'n1', 200, 200);

    expect(readNotes(bob)).toEqual(readNotes(alice));
    expect(readNotes(bob)[0]).toMatchObject({ text: 'hi', x: 200, y: 200 });
  });
});

describe('undo', () => {
  it("only undoes your own changes, never other people's", () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    connect(alice, bob);
    const aliceUndo = new Y.UndoManager(notesMap(alice));

    addNote(alice, note('alice-note'));
    aliceUndo.stopCapturing();
    addNote(bob, note('bob-note'));

    aliceUndo.undo();

    expect(ids(alice)).toEqual(['bob-note']);
    expect(ids(bob)).toEqual(['bob-note']);

    aliceUndo.redo();
    expect(ids(alice).sort()).toEqual(['alice-note', 'bob-note']);
  });

  it('brings back a deleted note with its text', () => {
    const doc = new Y.Doc();
    const undo = new Y.UndoManager(notesMap(doc));
    addNote(doc, { ...note('a'), text: 'keep me', color: 'pink' });
    undo.stopCapturing();

    removeNote(doc, 'a');
    expect(readNotes(doc)).toEqual([]);

    undo.undo();
    expect(readNotes(doc)[0]).toMatchObject({ id: 'a', text: 'keep me', color: 'pink' });
  });
});

describe('data from other people is never trusted', () => {
  it('replaces missing or wrong values with safe ones', () => {
    const doc = new Y.Doc();
    const map = notesMap(doc);
    const broken = new Y.Map<unknown>();
    broken.set('x', 'not a number');
    broken.set('y', Number.NaN);
    broken.set('color', 'purple');
    map.set('broken', broken);
    // Not even a note.
    (map as unknown as Y.Map<unknown>).set('junk', 'a plain string');

    expect(readNotes(doc)).toEqual([{ id: 'broken', x: 0, y: 0, text: '', color: 'yellow' }]);
  });
});
