import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { addNote, createNote, readNotes } from '@corkboard/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { RoomManager, type Connection } from '../src/realtime/rooms';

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
  it('starts the handshake when someone joins', () => {
    const rooms = new RoomManager();
    const a = fakeConnection();

    rooms.join('r1', a.connection);

    expect(a.sent).toHaveLength(1);
    expect(kind(a.sent[0])).toEqual([0, 0]); // sync step 1
  });

  it('puts people on the same board together and others apart', () => {
    const rooms = new RoomManager();
    const first = rooms.join('r1', fakeConnection().connection);
    const second = rooms.join('r1', fakeConnection().connection);
    const other = rooms.join('r2', fakeConnection().connection);

    expect(second).toBe(first);
    expect(other).not.toBe(first);
    expect(rooms.roomCount).toBe(2);
  });

  it('applies a change from one person and passes it to everyone in the room', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r1', bob.connection);
    const bobBefore = bob.sent.length;

    room.receive(alice.connection, updateMessage(aChange('n1')));

    expect(readNotes(room.doc).map((n) => n.id)).toEqual(['n1']);
    expect(bob.sent.length).toBe(bobBefore + 1);
    expect(kind(bob.sent[bob.sent.length - 1])).toEqual([0, 2]); // an update
  });

  it('answers a handshake with what the other side is missing', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    room.receive(alice.connection, updateMessage(aChange('n1')));

    // A newcomer says "I have nothing" (sync step 1 with an empty document).
    const newcomer = fakeConnection();
    rooms.join('r1', newcomer.connection);
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeSyncStep1(encoder, new Y.Doc());
    const before = newcomer.sent.length;
    room.receive(newcomer.connection, encoding.toUint8Array(encoder));

    expect(newcomer.sent.length).toBe(before + 1);
    expect(kind(newcomer.sent[newcomer.sent.length - 1])).toEqual([0, 1]); // sync step 2: the board
  });

  it('ignores message types it does not handle', () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = rooms.join('r1', a.connection);
    const before = a.sent.length;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 3); // "query awareness": the server does not use it
    room.receive(a.connection, encoding.toUint8Array(encoder));

    expect(a.sent.length).toBe(before);
  });

  it('refuses a broken message', () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = rooms.join('r1', a.connection);

    const bad = encoding.createEncoder();
    encoding.writeVarUint(bad, 0);
    encoding.writeVarUint(bad, 9); // no such sync message
    expect(() => room.receive(a.connection, encoding.toUint8Array(bad))).toThrow();
    expect(() => room.receive(a.connection, new Uint8Array([]))).toThrow();
  });

  it('does not send to a connection that is no longer open', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const closed = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r1', closed.connection);
    (closed.connection as { readyState: number }).readyState = 3;
    const before = closed.sent.length;

    room.receive(alice.connection, updateMessage(aChange('n1')));

    expect(closed.sent.length).toBe(before);
  });

  it('drops a board when the last person leaves, so the memory is freed', () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const b = fakeConnection();
    const room = rooms.join('r1', a.connection);
    rooms.join('r1', b.connection);

    rooms.leave(room, a.connection);
    expect(rooms.roomCount).toBe(1);

    rooms.leave(room, b.connection);
    expect(rooms.roomCount).toBe(0);
  });
});

describe('Room: who is here', () => {
  it("passes one person's details on to the others", () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r1', bob.connection);
    const ada = presence({ name: 'Ada' });

    room.receive(alice.connection, ada.announce());

    expect(awarenessEntries(last(bob.sent))).toEqual([
      { clientId: ada.clientId, state: { name: 'Ada' } },
    ]);
  });

  it('passes on later changes too, such as a moving mouse', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r1', bob.connection);
    const ada = presence({ name: 'Ada', cursor: null });
    room.receive(alice.connection, ada.announce());

    room.receive(alice.connection, ada.announce({ name: 'Ada', cursor: { x: 5, y: 6 } }));

    expect(awarenessEntries(last(bob.sent))[0].state).toEqual({
      name: 'Ada',
      cursor: { x: 5, y: 6 },
    });
  });

  it('tells a newcomer who is already here', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    const ada = presence({ name: 'Ada' });
    room.receive(alice.connection, ada.announce());

    const carol = fakeConnection();
    rooms.join('r1', carol.connection);

    expect(carol.sent).toHaveLength(2);
    expect(kind(carol.sent[0])).toEqual([0, 0]); // the board handshake comes first
    expect(awarenessEntries(carol.sent[1])).toEqual([
      { clientId: ada.clientId, state: { name: 'Ada' } },
    ]);
  });

  it('says nothing about people to a newcomer when nobody is here', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    rooms.join('r1', alice.connection);
    expect(alice.sent).toHaveLength(1);
  });

  it('tells everyone when someone leaves, and forgets them', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r1', bob.connection);
    const ada = presence({ name: 'Ada' });
    room.receive(alice.connection, ada.announce());

    rooms.leave(room, alice.connection);

    expect(awarenessEntries(last(bob.sent))).toEqual([{ clientId: ada.clientId, state: null }]);
    expect(room.awareness.getStates().size).toBe(0);
  });

  it('removes everyone a connection announced, if it announced several', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r1', bob.connection);
    const first = presence({ name: 'One' });
    const second = presence({ name: 'Two' });
    room.receive(alice.connection, first.announce());
    room.receive(alice.connection, second.announce());

    rooms.leave(room, alice.connection);

    expect(room.awareness.getStates().size).toBe(0);
  });

  it('ignores details from a connection that has already left', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const bob = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r1', bob.connection);
    rooms.leave(room, alice.connection);
    const before = bob.sent.length;

    room.receive(alice.connection, presence({ name: 'Ghost' }).announce());

    expect(bob.sent.length).toBe(before);
    expect(room.awareness.getStates().size).toBe(0);
  });

  it('keeps boards separate: details never cross to another board', () => {
    const rooms = new RoomManager();
    const alice = fakeConnection();
    const stranger = fakeConnection();
    const room = rooms.join('r1', alice.connection);
    rooms.join('r2', stranger.connection);
    const before = stranger.sent.length;

    room.receive(alice.connection, presence({ name: 'Ada' }).announce());

    expect(stranger.sent.length).toBe(before);
  });

  it('refuses a broken message about people', () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = rooms.join('r1', a.connection);

    expect(() => room.receive(a.connection, new Uint8Array([1]))).toThrow(); // nothing after the type
    expect(() => room.receive(a.connection, new Uint8Array([1, 5, 1]))).toThrow(); // cut short
  });
});
