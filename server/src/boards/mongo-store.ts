import { BOARD_KEY_PATTERN, type CreatedBoard } from '@corkboard/shared';
import { Binary, MongoClient, MongoServerError, ObjectId, type Collection } from 'mongodb';
import { generateKey, hashKey } from './keys.js';
import type { BoardAccess, BoardStore } from './store.js';

/** One saved board, as it is stored in the "boards" collection. */
interface BoardDocument {
  /** The edit key is stored only as a fingerprint. */
  editKeyHash: string;
  /** The view key is stored as it is: the edit page has to show it again later. */
  viewKey: string;
  /** The board's contents (a Yjs update). null until something is saved. */
  state: Binary | null;
  createdAt: Date;
  updatedAt: Date;
}

const OBJECT_ID = /^[0-9a-f]{24}$/;
const DUPLICATE_KEY = 11000;

function toObjectId(boardId: string): ObjectId | null {
  return OBJECT_ID.test(boardId) ? new ObjectId(boardId) : null;
}

/** Keeps boards in MongoDB (Atlas). */
export class MongoBoardStore implements BoardStore {
  private constructor(
    private readonly client: MongoClient,
    private readonly boards: Collection<BoardDocument>,
  ) {}

  /** Connects, and makes sure the lookups by key are fast and keys are unique. */
  static async connect(uri: string, dbName: string): Promise<MongoBoardStore> {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
    try {
      await client.connect();
      const boards = client.db(dbName).collection<BoardDocument>('boards');
      await boards.createIndex({ editKeyHash: 1 }, { unique: true });
      await boards.createIndex({ viewKey: 1 }, { unique: true });
      return new MongoBoardStore(client, boards);
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  async create(): Promise<CreatedBoard> {
    // Two random 128-bit keys never collide in practice, but the unique indexes would catch it.
    for (let attempt = 0; attempt < 3; attempt++) {
      const editKey = generateKey();
      const viewKey = generateKey();
      const now = new Date();
      try {
        await this.boards.insertOne({
          editKeyHash: hashKey(editKey),
          viewKey,
          state: null,
          createdAt: now,
          updatedAt: now,
        });
        return { editKey, viewKey };
      } catch (error) {
        if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) continue;
        throw error;
      }
    }
    throw new Error('Could not create a board with unique keys');
  }

  async resolve(key: string): Promise<BoardAccess | null> {
    // Checked again here (the callers check too): only a plain 22-character string reaches the query.
    if (!BOARD_KEY_PATTERN.test(key)) return null;
    const hash = hashKey(key);
    const board = await this.boards.findOne(
      { $or: [{ editKeyHash: hash }, { viewKey: key }] },
      { projection: { editKeyHash: 1, viewKey: 1 } }, // not the (large) saved contents
    );
    if (!board) return null;
    return {
      boardId: board._id.toHexString(),
      mode: board.editKeyHash === hash ? 'edit' : 'view',
      viewKey: board.viewKey,
    };
  }

  async load(boardId: string): Promise<Uint8Array | null> {
    const _id = toObjectId(boardId);
    if (!_id) return null;
    const board = await this.boards.findOne({ _id }, { projection: { state: 1 } });
    return board?.state ? board.state.value() : null;
  }

  async save(boardId: string, state: Uint8Array): Promise<void> {
    const _id = toObjectId(boardId);
    if (!_id) throw new Error(`Invalid board id ${boardId}`);
    const result = await this.boards.updateOne(
      { _id },
      { $set: { state: new Binary(state), updatedAt: new Date() } },
    );
    if (result.matchedCount === 0) throw new Error(`Board ${boardId} does not exist`);
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}
