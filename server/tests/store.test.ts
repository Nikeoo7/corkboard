/**
 * The same rules are checked against both places boards can be kept: the in-memory store and the
 * real MongoDB store (run against a throwaway MongoDB that starts just for these tests).
 */
import { BOARD_KEY_PATTERN } from '@corkboard/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoBoardStore } from '../src/boards/mongo-store';
import { MemoryBoardStore, type BoardStore } from '../src/boards/store';

let mongod: MongoMemoryServer;
const opened: BoardStore[] = [];

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
});

afterAll(async () => {
  for (const store of opened) await store.close();
  await mongod.stop();
});

const bytes = (...values: number[]) => new Uint8Array(values);

function contract(name: string, make: () => Promise<BoardStore>) {
  describe(`${name} board store`, () => {
    async function fresh() {
      const store = await make();
      opened.push(store);
      return store;
    }

    it('creates boards with two different, well-shaped keys', async () => {
      const store = await fresh();

      const { editKey, viewKey } = await store.create();

      expect(editKey).toMatch(BOARD_KEY_PATTERN);
      expect(viewKey).toMatch(BOARD_KEY_PATTERN);
      expect(editKey).not.toBe(viewKey);
    });

    it('finds a board by its edit key or its view key, with the right mode', async () => {
      const store = await fresh();
      const { editKey, viewKey } = await store.create();

      const edit = await store.resolve(editKey);
      const view = await store.resolve(viewKey);

      expect(edit).toMatchObject({ mode: 'edit', viewKey });
      expect(view).toMatchObject({ mode: 'view', viewKey });
      expect(edit?.boardId).toBe(view?.boardId);
    });

    it('gives different boards different ids', async () => {
      const store = await fresh();
      const a = await store.create();
      const b = await store.create();

      expect((await store.resolve(a.editKey))?.boardId).not.toBe(
        (await store.resolve(b.editKey))?.boardId,
      );
    });

    it('knows nothing about a key it never made', async () => {
      const store = await fresh();

      expect(await store.resolve('A'.repeat(22))).toBeNull();
      expect(await store.resolve('not a key')).toBeNull();
      expect(await store.resolve('')).toBeNull();
    });

    it('has nothing to load for a new board, then returns what was saved', async () => {
      const store = await fresh();
      const { editKey } = await store.create();
      const access = await store.resolve(editKey);
      if (!access) throw new Error('board missing');

      expect(await store.load(access.boardId)).toBeNull();

      await store.save(access.boardId, bytes(1, 2, 3));
      expect([...((await store.load(access.boardId)) ?? [])]).toEqual([1, 2, 3]);
    });

    it('replaces the saved state when saved again', async () => {
      const store = await fresh();
      const { editKey } = await store.create();
      const access = await store.resolve(editKey);
      if (!access) throw new Error('board missing');

      await store.save(access.boardId, bytes(1));
      await store.save(access.boardId, bytes(9, 9));

      expect([...((await store.load(access.boardId)) ?? [])]).toEqual([9, 9]);
    });

    it('keeps boards separate', async () => {
      const store = await fresh();
      const a = await store.create();
      const b = await store.create();
      const accessA = await store.resolve(a.editKey);
      const accessB = await store.resolve(b.editKey);
      if (!accessA || !accessB) throw new Error('board missing');

      await store.save(accessA.boardId, bytes(1));

      expect(await store.load(accessB.boardId)).toBeNull();
    });

    it('refuses to save to a board that does not exist', async () => {
      const store = await fresh();

      await expect(store.save('000000000000000000000000', bytes(1))).rejects.toThrow();
    });

    it('returns nothing for an id that is not a board id', async () => {
      const store = await fresh();

      expect(await store.load('nope')).toBeNull();
    });
  });
}

contract('Memory', async () => new MemoryBoardStore());

let dbCounter = 0;
contract('MongoDB', async () =>
  MongoBoardStore.connect(mongod.getUri(), `corkboard-test-${dbCounter++}`),
);

describe('MongoDB board store, specifics', () => {
  it('never keeps the edit key itself in the database', async () => {
    const dbName = `corkboard-test-raw-${dbCounter++}`;
    const store = await MongoBoardStore.connect(mongod.getUri(), dbName);
    opened.push(store);
    const { editKey, viewKey } = await store.create();

    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(mongod.getUri());
    try {
      const stored = JSON.stringify(await client.db(dbName).collection('boards').find().toArray());
      expect(stored).not.toContain(editKey);
      expect(stored).toContain(viewKey);
    } finally {
      await client.close();
    }
  });

  it('keeps boards after the connection is closed and reopened', async () => {
    const dbName = `corkboard-test-reopen-${dbCounter++}`;
    const first = await MongoBoardStore.connect(mongod.getUri(), dbName);
    const { editKey } = await first.create();
    const access = await first.resolve(editKey);
    if (!access) throw new Error('board missing');
    await first.save(access.boardId, bytes(7));
    await first.close();

    const second = await MongoBoardStore.connect(mongod.getUri(), dbName);
    opened.push(second);

    expect((await second.resolve(editKey))?.boardId).toBe(access.boardId);
    expect([...((await second.load(access.boardId)) ?? [])]).toEqual([7]);
  });
});
