import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';

/**
 * The first number of every message says what kind it is. These match what the y-websocket
 * client sends. Sync carries the board itself. Awareness carries "who is here": names, colors and
 * mouse positions. Any other kind of message is ignored.
 */
const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

/** What a room needs from a connection. A real WebSocket fits this, and so does a fake in tests. */
export interface Connection {
  readonly readyState: number;
  send(data: Uint8Array): void;
}

const OPEN = 1;

function sendTo(connection: Connection, message: Uint8Array) {
  if (connection.readyState !== OPEN) return;
  try {
    connection.send(message);
  } catch {
    // The connection broke while sending. Its own "close" event cleans it up.
  }
}

/** A message telling the receiver the awareness state of these people (or that they left). */
function awarenessMessage(awareness: awarenessProtocol.Awareness, clients: number[]) {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
  encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(awareness, clients));
  return encoding.toUint8Array(encoder);
}

/** Which awareness entries changed. Each number is the id of one person's browser. */
interface AwarenessChanges {
  added: number[];
  updated: number[];
  removed: number[];
}

/**
 * One shared board. The server holds a full copy of the Yjs document, so it can bring a new
 * person up to date, but it does not decide anything: it never says who "wins". Every change is
 * merged by Yjs, which gives the same result whatever order changes arrive in.
 */
export class Room {
  readonly doc = new Y.Doc();
  /** "Who is here" (names, colors, mouse positions). Temporary: it is never saved. */
  readonly awareness = new awarenessProtocol.Awareness(this.doc);
  /** Every open connection, with the awareness ids it has announced, so we can clear them on leave. */
  private readonly connections = new Map<Connection, Set<number>>();

  constructor(readonly boardId: string) {
    // Whenever the document changes, whoever caused it, tell everyone in the room.
    this.doc.on('update', (update: Uint8Array) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      for (const connection of this.connections.keys()) sendTo(connection, message);
    });

    // The server is not a person, so it has no state of its own to show.
    this.awareness.setLocalState(null);
    // Whenever anyone's awareness changes (including "still here" heartbeats), tell everyone.
    this.awareness.on(
      'update',
      ({ added, updated, removed }: AwarenessChanges, origin: unknown) => {
        // `origin` is the connection the change came from, or null when the server made the change.
        const owned = this.connections.get(origin as Connection);
        if (owned) {
          for (const id of added) owned.add(id);
          for (const id of removed) owned.delete(id);
        }
        const message = awarenessMessage(this.awareness, [...added, ...updated, ...removed]);
        for (const connection of this.connections.keys()) sendTo(connection, message);
      },
    );
  }

  get size() {
    return this.connections.size;
  }

  /**
   * Adds a connection and starts the handshake: "this is what I have, tell me what I am missing".
   * The newcomer is also told who is already here.
   */
  join(connection: Connection) {
    this.connections.set(connection, new Set());
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    sendTo(connection, encoding.toUint8Array(encoder));

    const here = Array.from(this.awareness.getStates().keys());
    if (here.length > 0) sendTo(connection, awarenessMessage(this.awareness, here));
  }

  /** Removes a connection, and tells everyone left that its people are gone. */
  leave(connection: Connection) {
    const owned = this.connections.get(connection);
    this.connections.delete(connection);
    if (owned && owned.size > 0) {
      awarenessProtocol.removeAwarenessStates(this.awareness, Array.from(owned), null);
    }
  }

  /**
   * Handles one message from a connection. Throws if the message is not valid, and the caller
   * then closes that connection.
   */
  receive(connection: Connection, data: Uint8Array) {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);

    if (type === MESSAGE_AWARENESS) {
      // A connection that already left must not bring people back, so it is ignored.
      if (!this.connections.has(connection)) return;
      // Applying it triggers the 'update' handler above, which passes it on to everyone.
      awarenessProtocol.applyAwarenessUpdate(
        this.awareness,
        decoding.readVarUint8Array(decoder),
        connection,
      );
      return;
    }
    if (type !== MESSAGE_SYNC) return; // any other kind of message is ignored

    const reply = encoding.createEncoder();
    encoding.writeVarUint(reply, MESSAGE_SYNC);
    // Applies a change from the client to the document, or prepares an answer to its handshake.
    syncProtocol.readSyncMessage(decoder, reply, this.doc, connection);
    if (encoding.length(reply) > 1) sendTo(connection, encoding.toUint8Array(reply));
  }

  destroy() {
    this.connections.clear();
    this.awareness.destroy(); // stops its timer
    this.doc.destroy();
  }
}

/** All the open boards. A board is dropped when its last person leaves (nothing is saved until Step 6). */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  /** Puts a connection into a board, creating the board if this is its first visitor. */
  join(boardId: string, connection: Connection): Room {
    let room = this.rooms.get(boardId);
    if (!room) {
      room = new Room(boardId);
      this.rooms.set(boardId, room);
    }
    room.join(connection);
    return room;
  }

  leave(room: Room, connection: Connection) {
    room.leave(connection);
    if (room.size === 0 && this.rooms.get(room.boardId) === room) {
      this.rooms.delete(room.boardId);
      room.destroy();
    }
  }

  get roomCount() {
    return this.rooms.size;
  }
}
