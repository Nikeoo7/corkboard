import {
  boardReducer,
  initialBoard,
  type BoardState,
  type ClientAction,
  type ServerMessage,
} from '@corkboard/shared';

/** Anything the server can send a message to. A real WebSocket, or a fake one in tests. */
export interface Client {
  send(message: ServerMessage): void;
}

interface Room {
  board: BoardState;
  clients: Set<Client>;
}

/**
 * Keeps one board per room id, in memory, and passes each change on to everyone else in the room.
 *
 * Deliberately simple: the server applies actions in the order they arrive and relays them.
 * It knows nothing about who was "first" on the screen. That is exactly where this approach
 * runs into trouble. See docs/websocket-limits.md.
 */
export class RoomManager {
  private rooms = new Map<string, Room>();

  /** Adds a client to a room and sends it the board as it is right now. */
  join(boardId: string, client: Client) {
    let room = this.rooms.get(boardId);
    if (!room) {
      room = { board: initialBoard, clients: new Set() };
      this.rooms.set(boardId, room);
    }
    room.clients.add(client);
    client.send({ type: 'snapshot', notes: room.board.notes });
  }

  /** Applies a client's action to the room's board and tells everyone else about it. */
  receive(boardId: string, from: Client, action: ClientAction) {
    const room = this.rooms.get(boardId);
    if (!room?.clients.has(from)) return;

    const next = boardReducer(room.board, action);
    if (next === room.board) return; // the action changed nothing (unknown id, duplicate...)
    room.board = next;

    for (const client of room.clients) {
      if (client !== from) client.send({ type: 'action', action });
    }
  }

  /** Removes a client. A room with nobody in it is dropped (nothing is saved until Step 6). */
  leave(boardId: string, client: Client) {
    const room = this.rooms.get(boardId);
    if (!room) return;
    room.clients.delete(client);
    if (room.clients.size === 0) this.rooms.delete(boardId);
  }

  get roomCount() {
    return this.rooms.size;
  }
}
