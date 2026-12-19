import type { BoardMode } from '@corkboard/shared';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { DEFAULT_SAVER_TIMING, Saver, type SaverTiming } from './saver.js';

/**
 * The first number of every message says what kind it is. These match what the y-websocket
 * client sends. Sync carries the board itself. Awareness carries "who is here": names, colors and
 * mouse positions. Any other kind of message is ignored.
 */
const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

/** One browser announces itself as one person. A few more are allowed, a flood is not. */
const MAX_AWARENESS_IDS = 4;

/** A real board (200 notes of 500 characters) is around 100 KB. Anything beyond this is not saved. */
const MAX_BOARD_BYTES = 2 * 1024 * 1024;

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

/** Who is connected through one connection: what they may do, and which ids they announced. */
interface Member {
  mode: BoardMode;
  /** The awareness ids this connection announced, so we know whom to remove when it closes. */
  owned: Set<number>;
}

export interface RoomOptions {
  /** The saved contents of the board to start from, if any. */
  state?: Uint8Array | null;
  /** How to save the board. Without it, the board only lives in memory. */
  save?: (state: Uint8Array) => Promise<void>;
  saveTiming?: SaverTiming;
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
  private readonly members = new Map<Connection, Member>();
  private readonly saver: Saver | null;
  destroyed = false;

  constructor(
    readonly boardId: string,
    options: RoomOptions = {},
  ) {
    // The saved board is put in before anything is listening, so loading it does not count as a
    // change that needs saving again. If it is damaged this throws, and nobody can open the board.
    if (options.state) Y.applyUpdate(this.doc, options.state);

    const { save } = options;
    this.saver = save
      ? new Saver(
          async () => {
            const state = Y.encodeStateAsUpdate(this.doc);
            if (state.byteLength > MAX_BOARD_BYTES) {
              console.warn(`Board ${boardId} is too large to save (${state.byteLength} bytes)`);
              return;
            }
            await save(state);
          },
          (error) => console.error(`Could not save board ${boardId}:`, error),
          options.saveTiming,
        )
      : null;

    // Whenever the document changes, whoever caused it, tell everyone in the room, and save it soon.
    this.doc.on('update', (update: Uint8Array) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      for (const connection of this.members.keys()) sendTo(connection, message);
      this.saver?.markDirty();
    });

    // The server is not a person, so it has no state of its own to show.
    this.awareness.setLocalState(null);
    // Whenever anyone's awareness changes (including "still here" heartbeats), tell everyone.
    this.awareness.on(
      'update',
      ({ added, updated, removed }: AwarenessChanges, origin: unknown) => {
        // `origin` is the connection the change came from, or null when the server made the change.
        const owned = this.members.get(origin as Connection)?.owned;
        if (owned) {
          for (const id of added) owned.add(id);
          for (const id of removed) owned.delete(id);
        }
        const message = awarenessMessage(this.awareness, [...added, ...updated, ...removed]);
        for (const connection of this.members.keys()) sendTo(connection, message);
      },
    );
  }

  get size() {
    return this.members.size;
  }

  /**
   * Adds a connection and starts the handshake: "this is what I have, tell me what I am missing".
   * The newcomer is also told who is already here.
   */
  join(connection: Connection, mode: BoardMode = 'edit') {
    this.members.set(connection, { mode, owned: new Set() });
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    sendTo(connection, encoding.toUint8Array(encoder));

    const here = Array.from(this.awareness.getStates().keys());
    if (here.length > 0) sendTo(connection, awarenessMessage(this.awareness, here));
  }

  /** Removes a connection, and tells everyone left that its people are gone. */
  leave(connection: Connection) {
    const owned = this.members.get(connection)?.owned;
    this.members.delete(connection);
    if (owned && owned.size > 0) {
      awarenessProtocol.removeAwarenessStates(this.awareness, Array.from(owned), null);
    }
  }

  /**
   * Handles one message from a connection. Throws if the message is not valid, and the caller
   * then closes that connection.
   */
  receive(connection: Connection, data: Uint8Array) {
    // A connection that already left must not bring anything back, so it is ignored.
    const member = this.members.get(connection);
    if (!member) return;

    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);

    if (type === MESSAGE_AWARENESS) {
      // Applying it triggers the 'update' handler in the constructor, which passes it on to everyone.
      awarenessProtocol.applyAwarenessUpdate(
        this.awareness,
        decoding.readVarUint8Array(decoder),
        connection,
      );
      if (member.owned.size > MAX_AWARENESS_IDS)
        throw new Error('Too many people in one connection');
      return;
    }
    if (type !== MESSAGE_SYNC) return; // any other kind of message is ignored

    const reply = encoding.createEncoder();
    encoding.writeVarUint(reply, MESSAGE_SYNC);
    if (member.mode === 'view') {
      // A view-only link may ask for the board (sync step 1) and nothing else. Anything that would
      // change the board (step 2 or an update) is dropped here, so the browser's own buttons are
      // not the only thing keeping a viewer from editing.
      const kind = decoding.readVarUint(decoder);
      if (kind !== syncProtocol.messageYjsSyncStep1) return;
      syncProtocol.readSyncStep1(decoder, reply, this.doc);
    } else {
      // Applies a change from the client to the document, or prepares an answer to its handshake.
      syncProtocol.readSyncMessage(decoder, reply, this.doc, connection);
    }
    if (encoding.length(reply) > 1) sendTo(connection, encoding.toUint8Array(reply));
  }

  /** Saves the board now if it has unsaved changes. Rejects if saving failed. */
  async flush() {
    await this.saver?.flush();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.saver?.dispose();
    this.members.clear();
    this.awareness.destroy(); // stops its timer
    this.doc.destroy();
  }
}

/** What the rooms need from the place boards are saved. */
export interface RoomStore {
  load(boardId: string): Promise<Uint8Array | null>;
  save(boardId: string, state: Uint8Array): Promise<void>;
}

/**
 * All the open boards. A board is opened (loaded from the store) when its first person arrives,
 * and closed again when its last person leaves, after one final save.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly loading = new Map<string, Promise<Room>>();

  constructor(
    private readonly store?: RoomStore,
    private readonly timing: SaverTiming = DEFAULT_SAVER_TIMING,
  ) {}

  /**
   * Puts a connection into a board, opening the board first if this is its first visitor. If the
   * board cannot be loaded this throws, and the connection must be refused: starting from an empty
   * board would later overwrite the real one.
   */
  async join(boardId: string, connection: Connection, mode: BoardMode = 'edit'): Promise<Room> {
    for (;;) {
      const room = this.rooms.get(boardId) ?? (await this.open(boardId));
      if (room.destroyed) continue; // it closed while we waited: open it again
      room.join(connection, mode);
      return room;
    }
  }

  /** Several people arriving together share one load. */
  private open(boardId: string): Promise<Room> {
    let pending = this.loading.get(boardId);
    if (!pending) {
      pending = this.load(boardId).finally(() => this.loading.delete(boardId));
      this.loading.set(boardId, pending);
    }
    return pending;
  }

  private async load(boardId: string): Promise<Room> {
    const { store } = this;
    const state = store ? await store.load(boardId) : null;
    const room = new Room(boardId, {
      state,
      save: store ? (current) => store.save(boardId, current) : undefined,
      saveTiming: this.timing,
    });
    this.rooms.set(boardId, room);
    return room;
  }

  leave(room: Room, connection: Connection) {
    room.leave(connection);
    if (room.size === 0) void this.settle(room);
  }

  /**
   * An empty board is saved one last time and then dropped from memory. If somebody arrives while
   * it is saving, they simply join it and it stays. If saving fails it stays in memory and is tried
   * again, so the last changes are not lost just because the database blinked.
   */
  private async settle(room: Room) {
    if (room.destroyed) return;
    try {
      await room.flush();
    } catch (error) {
      console.error(`Could not save board ${room.boardId} before closing it:`, error);
      setTimeout(() => void this.settle(room), this.timing.retryMs).unref();
      return;
    }
    if (room.size === 0 && !room.destroyed && this.rooms.get(room.boardId) === room) {
      this.rooms.delete(room.boardId);
      room.destroy();
    }
  }

  /** Saves every open board and closes them all. Used when the server is shutting down. */
  async closeAll() {
    const open = [...this.rooms.values()];
    await Promise.allSettled(open.map((room) => room.flush()));
    for (const room of open) {
      this.rooms.delete(room.boardId);
      room.destroy();
    }
  }

  get roomCount() {
    return this.rooms.size;
  }
}
