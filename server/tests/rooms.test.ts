import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { addNote, createNote, readNotes } from '@corkboard/shared';
import { describe, expect, it } from 'vitest';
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

  it('ignores message types it does not handle yet', () => {
    const rooms = new RoomManager();
    const a = fakeConnection();
    const room = rooms.join('r1', a.connection);
    const before = a.sent.length;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 1); // awareness
    encoding.writeVarUint(encoder, 0);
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
