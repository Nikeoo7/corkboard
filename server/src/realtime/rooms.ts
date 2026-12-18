import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';

/**
 * The first number of every message says what kind it is. These match what the y-websocket
 * client sends. Awareness (live cursors) arrives in Step 5; until then those messages are ignored.
 */
const MESSAGE_SYNC = 0;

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

/**
 * One shared board. The server holds a full copy of the Yjs document, so it can bring a new
 * person up to date, but it does not decide anything: it never says who "wins". Every change is
 * merged by Yjs, which gives the same result whatever order changes arrive in.
 */
export class Room {
  readonly doc = new Y.Doc();
  private readonly connections = new Set<Connection>();

  constructor(readonly boardId: string) {
    // Whenever the document changes, whoever caused it, tell everyone in the room.
    this.doc.on('update', (update: Uint8Array) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      for (const connection of this.connections) sendTo(connection, message);
    });
  }

  get size() {
    return this.connections.size;
  }

  /** Adds a connection and starts the handshake: "this is what I have, tell me what I am missing". */
  join(connection: Connection) {
    this.connections.add(connection);
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    sendTo(connection, encoding.toUint8Array(encoder));
  }

  leave(connection: Connection) {
    this.connections.delete(connection);
  }

  /**
   * Handles one message from a connection. Throws if the message is not valid, and the caller
   * then closes that connection.
   */
  receive(connection: Connection, data: Uint8Array) {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);
    if (type !== MESSAGE_SYNC) return; // awareness etc.: not handled yet

    const reply = encoding.createEncoder();
    encoding.writeVarUint(reply, MESSAGE_SYNC);
    // Applies a change from the client to the document, or prepares an answer to its handshake.
    syncProtocol.readSyncMessage(decoder, reply, this.doc, connection);
    if (encoding.length(reply) > 1) sendTo(connection, encoding.toUint8Array(reply));
  }

  destroy() {
    this.connections.clear();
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
