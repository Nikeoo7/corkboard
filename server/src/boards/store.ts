import { randomUUID } from 'node:crypto';
import { BOARD_KEY_PATTERN, type BoardMode, type CreatedBoard } from '@corkboard/shared';
import { generateKey, hashKey } from './keys.js';

/** What a link allows, and which board it opens. */
export interface BoardAccess {
  /** The board's private id. Only the server knows it; people only ever hold keys. */
  boardId: string;
  mode: BoardMode;
  /** The key of the board's view-only link. */
  viewKey: string;
}

/** Where boards and their links are kept. There is a MongoDB version and an in-memory one. */
export interface BoardStore {
  /** Makes a new, empty board with an edit key and a view key. */
  create(): Promise<CreatedBoard>;
  /** Finds out what a key opens. null if no board has this key. */
  resolve(key: string): Promise<BoardAccess | null>;
  /** The saved contents of a board (a Yjs update), or null if nothing was saved yet. */
  load(boardId: string): Promise<Uint8Array | null>;
  save(boardId: string, state: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

interface MemoryBoard {
  editKeyHash: string;
  viewKey: string;
  state: Uint8Array | null;
}

/**
 * Keeps everything in the server's memory, so it is gone when the server stops. It is used in
 * tests, and when no database is set up. It follows the same rules as the MongoDB version.
 */
export class MemoryBoardStore implements BoardStore {
  private readonly boards = new Map<string, MemoryBoard>();
  private readonly byEditHash = new Map<string, string>();
  private readonly byViewKey = new Map<string, string>();

  async create(): Promise<CreatedBoard> {
    const editKey = generateKey();
    const viewKey = generateKey();
    const boardId = randomUUID();
    this.boards.set(boardId, { editKeyHash: hashKey(editKey), viewKey, state: null });
    this.byEditHash.set(hashKey(editKey), boardId);
    this.byViewKey.set(viewKey, boardId);
    return { editKey, viewKey };
  }

  async resolve(key: string): Promise<BoardAccess | null> {
    if (!BOARD_KEY_PATTERN.test(key)) return null;
    const editId = this.byEditHash.get(hashKey(key));
    const boardId = editId ?? this.byViewKey.get(key);
    const board = boardId === undefined ? undefined : this.boards.get(boardId);
    if (boardId === undefined || !board) return null;
    return { boardId, mode: editId === undefined ? 'view' : 'edit', viewKey: board.viewKey };
  }

  async load(boardId: string): Promise<Uint8Array | null> {
    const state = this.boards.get(boardId)?.state;
    return state ? state.slice() : null;
  }

  async save(boardId: string, state: Uint8Array): Promise<void> {
    const board = this.boards.get(boardId);
    if (!board) throw new Error(`Board ${boardId} does not exist`);
    board.state = state.slice(); // a copy, so later changes to the caller's array cannot alter it
  }

  async close(): Promise<void> {}

  /** For tests: how many boards exist. */
  get size() {
    return this.boards.size;
  }
}
