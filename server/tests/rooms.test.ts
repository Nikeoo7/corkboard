import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { addNote, createNote, readNotes } from '@corkboard/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomManager, type Connection, type RoomStore } from '../src/realtime/rooms';

/** A pretend connection that remembers everything it was sent. */
function fakeConnection() {
  const sent: Uint8Array[] = [];
  const connection: Connection = { readyState: 1, send: (data) => sent.push(data) };
  return { connection, sent };
}

/** The kind of message it is: [0, 0] = sync step 1, [0, 1] = step 2, [0, 2] = update. */
function kind(message: Uint8Array) {
  const decoder = decoding.createDecoder(message);
  return [decoding.readVarUint(decoder), decoding.readVarUint(decoder)];
}

/** A message carrying one change, as a browser would send it. */
function updateMessage(update: Uint8Array) {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, 0);
  syncProtocol.writeUpdate(encoder, update);
  return encoding.toUint8Array(encoder);
}

/** Makes one change on a fresh document and returns it as an update. */
function aChange(id: string) {
  const doc = new Y.Doc();
  let update: Uint8Array = new Uint8Array();
  doc.on('update', (u: Uint8Array) => (update = u));
  addNote(doc, createNote(0, id));
  return update;
}

// Each Awareness runs a timer, so tests stop the ones they made.
const made: Awareness[] = [];
afterEach(() => {
  for (const awareness of made.splice(0)) awareness.destroy();
});

/** A pretend browser's "who I am" data: its own state, and the message that announces it. */
function presence(state: object | null) {
  const awareness = new Awareness(new Y.Doc());
  made.push(awareness);
  awareness.setLocalState(state);
  return {
    clientId: awareness.clientID,
    /** Change the state (this raises the clock, like a real browser does), then announce it. */
    announce(next: object | null = state) {
      awareness.setLocalState(next);
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 1); // awareness
      encoding.writeVarUint8Array(encoder, encodeAwarenessUpdate(awareness, [awareness.clientID]));
      return encoding.toUint8Array(encoder);
    },
  };
}

/** Reads an awareness message: which browsers it is about, and what it says about each (null = left). */
function awarenessEntries(message: Uint8Array) {
  const decoder = decoding.createDecoder(message);
  expect(decoding.readVarUint(decoder)).toBe(1);
  const update = decoding.createDecoder(decoding.readVarUint8Array(decoder));
  const entries: Array<{ clientId: number; state: unknown }> = [];
  for (let count = decoding.readVarUint(update); count > 0; count--) {
    const clientId = decoding.readVarUint(update);
    decoding.readVarUint(update); // the clock
    entries.push({ clientId, state: JSON.parse(decoding.readVarString(update)) });
  }
  return entries;
}

const last = <T>(items: T[]) => items[items.length - 1];

describe('RoomManager', () => {
  it('starts the handshake when someone joins', async () => {
    const rooms = new RoomManager();
    const a = fakeConnection();

    await rooms.join('r1', a.connection);

    expect(a.sent).toHaveLength(1);
    expect(kind(a.sent[0])).toEqual([0, 0]); // sync step 1
  });

  it('puts people on the same board together and others apart', async () => {
    const rooms = new RoomManager();
    const first = await rooms.join('r1', fakeConnection().connection);
    const second = await rooms.join('r1', fakeConnection().connection);
    const other = await rooms.join('r2', fakeConnection().connection);

    expect(second).toBe(first);
    expect(other).not.toBe(first);
    expect(rooms.roomCount).toBe(2);
  });

  it('applies a change from one person and passes it to everyone in the room', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r1', bob.connection);
    const bobBefore = bob.sent.length;

    room.receive(alice.connection, updateMessage(aChange('n1')));

    expect(readNotes(room.doc).map((n) => n.id)).toEqual(['n1']);
    expect(bob.sent.length).toBe(bobBefore + 1);
    expect(kind(bob.sent[bob.sent.length - 1])).toEqual([0, 2]); // an update
  });

  it('answers a handshake with what the other side is missing', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    room.receive(alice.connection, updateMessage(aChange('n1')));

    // A newcomer says "I have nothing" (sync step 1 with an empty document).
    const newcomer = fakeConnection();
    await rooms.join('r1', newcomer.connection);
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeSyncStep1(encoder, new Y.Doc());
    const before = newcomer.sent.length;
    room.receive(newcomer.connection, encoding.toUint8Array(encoder));

    expect(newcomer.sent.length).toBe(before + 1);
    expect(kind(newcomer.sent[newcomer.sent.length - 1])).toEqual([0, 1]); // sync step 2: the board
  });

  it('ignores message types it does not handle', async () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = await rooms.join('r1', a.connection);
    const before = a.sent.length;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 3); // "query awareness": the server does not use it
    room.receive(a.connection, encoding.toUint8Array(encoder));

    expect(a.sent.length).toBe(before);
  });

  it('refuses a broken message', async () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = await rooms.join('r1', a.connection);

    const bad = encoding.createEncoder();
    encoding.writeVarUint(bad, 0);
    encoding.writeVarUint(bad, 9); // no such sync message
    expect(() => room.receive(a.connection, encoding.toUint8Array(bad))).toThrow();
    expect(() => room.receive(a.connection, new Uint8Array([]))).toThrow();
  });

  it('does not send to a connection that is no longer open', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const closed = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r1', closed.connection);
    (closed.connection as { readyState: number }).readyState = 3;
    const before = closed.sent.length;

    room.receive(alice.connection, updateMessage(aChange('n1')));

    expect(closed.sent.length).toBe(before);
  });

  it('drops a board when the last person leaves, so the memory is freed', async () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const b = fakeConnection();
    const room = await rooms.join('r1', a.connection);
    await rooms.join('r1', b.connection);

    rooms.leave(room, a.connection);
    expect(rooms.roomCount).toBe(1);

    rooms.leave(room, b.connection);
    await vi.waitFor(() => expect(rooms.roomCount).toBe(0)); // it is saved first, so not instant
  });
});

describe('Room: who is here', () => {
  it("passes one person's details on to the others", async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r1', bob.connection);
    const ada = presence({ name: 'Ada' });

    room.receive(alice.connection, ada.announce());

    expect(awarenessEntries(last(bob.sent))).toEqual([
      { clientId: ada.clientId, state: { name: 'Ada' } },
    ]);
  });

  it('passes on later changes too, such as a moving mouse', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r1', bob.connection);
    const ada = presence({ name: 'Ada', cursor: null });
    room.receive(alice.connection, ada.announce());

    room.receive(alice.connection, ada.announce({ name: 'Ada', cursor: { x: 5, y: 6 } }));

    expect(awarenessEntries(last(bob.sent))[0].state).toEqual({
      name: 'Ada',
      cursor: { x: 5, y: 6 },
    });
  });

  it('tells a newcomer who is already here', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    const ada = presence({ name: 'Ada' });
    room.receive(alice.connection, ada.announce());

    const carol = fakeConnection();
    await rooms.join('r1', carol.connection);

    expect(carol.sent).toHaveLength(2);
    expect(kind(carol.sent[0])).toEqual([0, 0]); // the board handshake comes first
    expect(awarenessEntries(carol.sent[1])).toEqual([
      { clientId: ada.clientId, state: { name: 'Ada' } },
    ]);
  });

  it('says nothing about people to a newcomer when nobody is here', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    await rooms.join('r1', alice.connection);
    expect(alice.sent).toHaveLength(1);
  });

  it('tells everyone when someone leaves, and forgets them', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r1', bob.connection);
    const ada = presence({ name: 'Ada' });
    room.receive(alice.connection, ada.announce());

    rooms.leave(room, alice.connection);

    expect(awarenessEntries(last(bob.sent))).toEqual([{ clientId: ada.clientId, state: null }]);
    expect(room.awareness.getStates().size).toBe(0);
  });

  it('removes everyone a connection announced, if it announced several', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r1', bob.connection);
    const first = presence({ name: 'One' });
    const second = presence({ name: 'Two' });
    room.receive(alice.connection, first.announce());
    room.receive(alice.connection, second.announce());

    rooms.leave(room, alice.connection);

    expect(room.awareness.getStates().size).toBe(0);
  });

  it('ignores details from a connection that has already left', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r1', bob.connection);
    rooms.leave(room, alice.connection);
    const before = bob.sent.length;

    room.receive(alice.connection, presence({ name: 'Ghost' }).announce());

    expect(bob.sent.length).toBe(before);
    expect(room.awareness.getStates().size).toBe(0);
  });

  it('keeps boards separate: details never cross to another board', async () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const stranger = fakeConnection();
    const room = await rooms.join('r1', alice.connection);
    await rooms.join('r2', stranger.connection);
    const before = stranger.sent.length;

    room.receive(alice.connection, presence({ name: 'Ada' }).announce());

    expect(stranger.sent.length).toBe(before);
  });

  it('refuses a broken message about people', async () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = await rooms.join('r1', a.connection);

    expect(() => room.receive(a.connection, new Uint8Array([1]))).toThrow(); // nothing after the type
    expect(() => room.receive(a.connection, new Uint8Array([1, 5, 1]))).toThrow(); // cut short
  });
});

/** A sync step 1 message from a browser that has nothing yet: "send me the whole board". */
function stepOneMessage() {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, 0);
  syncProtocol.writeSyncStep1(encoder, new Y.Doc());
  return encoding.toUint8Array(encoder);
}

/** A sync step 2 message: a browser pushing a whole copy of its board to the server. */
function stepTwoMessage(doc: Y.Doc) {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, 0);
  syncProtocol.writeSyncStep2(encoder, doc);
  return encoding.toUint8Array(encoder);
}

describe('Room: view-only links', () => {
  async function boardWithEditorAndViewer() {
    const rooms = new RoomManager();
    const editor = fakeConnection();
    const viewer = fakeConnection();
    const room = await rooms.join('r1', editor.connection);
    await rooms.join('r1', viewer.connection, 'view');
    return { room, editor, viewer };
  }

  it('lets a viewer receive the board', async () => {
    const { room, editor, viewer } = await boardWithEditorAndViewer();
    room.receive(editor.connection, updateMessage(aChange('n1')));

    room.receive(viewer.connection, stepOneMessage());

    expect(kind(last(viewer.sent))).toEqual([0, 1]); // sync step 2: here is the board
  });

  it('ignores a change sent by a viewer', async () => {
    const { room, editor, viewer } = await boardWithEditorAndViewer();
    const before = editor.sent.length;

    room.receive(viewer.connection, updateMessage(aChange('hacked')));

    expect(readNotes(room.doc)).toEqual([]);
    expect(editor.sent.length).toBe(before); // nobody was told about a change
  });

  it('ignores a viewer pushing their whole copy of the board', async () => {
    const { room, viewer } = await boardWithEditorAndViewer();
    const theirs = new Y.Doc();
    Y.applyUpdate(theirs, aChange('hacked'));

    room.receive(viewer.connection, stepTwoMessage(theirs));

    expect(readNotes(room.doc)).toEqual([]);
  });

  it('still lets an editor change the board, and the viewer sees it', async () => {
    const { room, editor, viewer } = await boardWithEditorAndViewer();

    room.receive(editor.connection, updateMessage(aChange('n1')));

    expect(readNotes(room.doc).map((n) => n.id)).toEqual(['n1']);
    expect(kind(last(viewer.sent))).toEqual([0, 2]);
  });

  it('still lets a viewer be seen on the board', async () => {
    const { room, editor, viewer } = await boardWithEditorAndViewer();
    const visitor = presence({ name: 'Visitor' });

    room.receive(viewer.connection, visitor.announce());

    expect(awarenessEntries(last(editor.sent))).toEqual([
      { clientId: visitor.clientId, state: { name: 'Visitor' } },
    ]);
  });
});

describe('Room: limits', () => {
  it('refuses a connection that announces too many people', async () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = await rooms.join('r1', a.connection);
    for (let i = 0; i < 4; i++) room.receive(a.connection, presence({ name: `P${i}` }).announce());

    expect(() => room.receive(a.connection, presence({ name: 'P4' }).announce())).toThrow(
      /Too many people/,
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Saving and loading

const FAST = { delayMs: 20, maxWaitMs: 60, retryMs: 20 };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The state of a board that already holds notes with these ids. */
function savedState(...ids: string[]) {
  const doc = new Y.Doc();
  ids.forEach((id, i) => addNote(doc, createNote(i, id)));
  return Y.encodeStateAsUpdate(doc);
}

/** A pretend database that remembers what it was asked, and can be told to fail. */
function fakeStore(initial: Uint8Array | null = null) {
  const store = {
    loads: 0,
    attempts: 0,
    saves: [] as Uint8Array[],
    failLoad: false,
    failSave: false,
    saveDelayMs: 0,
    async load(_boardId: string) {
      store.loads++;
      if (store.failLoad) throw new Error('db down');
      return initial;
    },
    async save(_boardId: string, state: Uint8Array) {
      store.attempts++;
      if (store.saveDelayMs) await sleep(store.saveDelayMs);
      if (store.failSave) throw new Error('db down');
      store.saves.push(state);
    },
  } satisfies RoomStore & Record<string, unknown>;
  return store;
}

const idsIn = (doc: Y.Doc) =>
  readNotes(doc)
    .map((n) => n.id)
    .sort();

describe('RoomManager: saving and loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens a board with what was saved', async () => {
    const rooms = new RoomManager(fakeStore(savedState('n1', 'n2')), FAST);

    const room = await rooms.join('b1', fakeConnection().connection);

    expect(idsIn(room.doc)).toEqual(['n1', 'n2']);
  });

  it('opens an empty board when nothing was saved yet', async () => {
    const rooms = new RoomManager(fakeStore(null), FAST);

    const room = await rooms.join('b1', fakeConnection().connection);

    expect(readNotes(room.doc)).toEqual([]);
  });

  it('does not save a board just because it was loaded', async () => {
    const store = fakeStore(savedState('n1'));
    const rooms = new RoomManager(store, FAST);
    await rooms.join('b1', fakeConnection().connection);

    await sleep(150); // longer than the longest wait

    expect(store.attempts).toBe(0);
  });

  it('saves changes soon, and many quick changes make one save', async () => {
    const store = fakeStore();
    const rooms = new RoomManager(store, FAST);
    const a = fakeConnection();
    const room = await rooms.join('b1', a.connection);

    for (let i = 0; i < 5; i++) room.receive(a.connection, updateMessage(aChange(`n${i}`)));

    await vi.waitFor(() => expect(store.saves).toHaveLength(1));
    await sleep(100);
    expect(store.saves).toHaveLength(1);
    const saved = new Y.Doc();
    Y.applyUpdate(saved, store.saves[0]);
    expect(readNotes(saved)).toHaveLength(5);
  });

  it('saves one last time when the last person leaves, then frees the board', async () => {
    const store = fakeStore();
    const rooms = new RoomManager(store, { delayMs: 60_000, maxWaitMs: 60_000, retryMs: 20 });
    const a = fakeConnection();
    const room = await rooms.join('b1', a.connection);
    room.receive(a.connection, updateMessage(aChange('n1')));
    expect(store.saves).toHaveLength(0); // the normal wait is a minute, so nothing yet

    rooms.leave(room, a.connection);

    await vi.waitFor(() => expect(rooms.roomCount).toBe(0));
    expect(store.saves).toHaveLength(1);
  });

  it('keeps a board that could not be saved in memory, and tries again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = fakeStore();
    store.failSave = true;
    const rooms = new RoomManager(store, FAST);
    const a = fakeConnection();
    const room = await rooms.join('b1', a.connection);
    room.receive(a.connection, updateMessage(aChange('n1')));

    rooms.leave(room, a.connection);
    await vi.waitFor(() => expect(store.attempts).toBeGreaterThanOrEqual(2));
    expect(rooms.roomCount).toBe(1); // still here, so the work is not lost

    store.failSave = false; // the database is back
    await vi.waitFor(() => expect(rooms.roomCount).toBe(0));
    expect(store.saves).toHaveLength(1);
  });

  it('does not open a board that could not be loaded, and can try again later', async () => {
    const store = fakeStore(savedState('precious'));
    store.failLoad = true;
    const rooms = new RoomManager(store, FAST);

    await expect(rooms.join('b1', fakeConnection().connection)).rejects.toThrow('db down');
    expect(rooms.roomCount).toBe(0);
    expect(store.attempts).toBe(0); // an empty board was never saved over the real one

    store.failLoad = false;
    const room = await rooms.join('b1', fakeConnection().connection);
    expect(idsIn(room.doc)).toEqual(['precious']);
  });

  it('lets people who arrive together share one load', async () => {
    const store = fakeStore(savedState('n1'));
    const rooms = new RoomManager(store, FAST);

    const [first, second, third] = await Promise.all([
      rooms.join('b1', fakeConnection().connection),
      rooms.join('b1', fakeConnection().connection),
      rooms.join('b1', fakeConnection().connection),
    ]);

    expect(store.loads).toBe(1);
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(first.size).toBe(3);
  });

  it('keeps a board open if somebody arrives while it is being saved', async () => {
    const store = fakeStore();
    store.saveDelayMs = 80;
    const rooms = new RoomManager(store, FAST);
    const a = fakeConnection();
    const room = await rooms.join('b1', a.connection);
    room.receive(a.connection, updateMessage(aChange('n1')));

    rooms.leave(room, a.connection); // the last save starts
    const again = await rooms.join('b1', fakeConnection().connection);
    await sleep(200); // the save finishes

    expect(again).toBe(room);
    expect(rooms.roomCount).toBe(1); // somebody is in it, so it stays
  });

  it('saves every open board when the server shuts down', async () => {
    const store = fakeStore();
    const rooms = new RoomManager(store, { delayMs: 60_000, maxWaitMs: 60_000, retryMs: 20 });
    for (const id of ['b1', 'b2']) {
      const a = fakeConnection();
      const room = await rooms.join(id, a.connection);
      room.receive(a.connection, updateMessage(aChange('n1')));
    }

    await rooms.closeAll();

    expect(store.saves).toHaveLength(2);
    expect(rooms.roomCount).toBe(0);
  });
});
