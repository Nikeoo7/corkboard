/**
 * Simulated people on the real server. Each one has their own copy of the board and edits it at
 * random while others do the same, some drop offline or lose their connection, and sometimes the
 * server restarts. In the end every copy, and the board saved in the database, must be identical.
 *
 * Each test runs with several seeds:
 *   CONVERGENCE_SEED=3 npm test -w server       repeats seed 3
 *   CONVERGENCE_SEEDS=20 npm test -w server     runs seeds 1 to 20
 * The edits each person makes depend only on the seed. How they interleave depends on timing, so
 * a failure may need a few repeats of its seed to show up again.
 */
import type { AddressInfo } from 'node:net';
import { notesMap, readNotes, seedList, snapshot } from '@corkboard/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createServer } from '../src/server';
import { SimulatedUser } from './helpers/simulated-user';
import { sleep, waitFor } from './helpers/wait';

const SEEDS = seedList(process.env, 2);
const SAVE_FAST = { delayMs: 30, maxWaitMs: 100, retryMs: 30 };

let running: ReturnType<typeof createServer>;
let port: number;
let users: SimulatedUser[] = [];

async function listen(store?: ReturnType<typeof createServer>['store'], wantedPort = 0) {
  running = createServer({ store, saveTiming: SAVE_FAST });
  await new Promise<void>((resolve) => running.server.listen(wantedPort, resolve));
  port = (running.server.address() as AddressInfo).port;
}

async function shutdown() {
  await running.realtime.close();
  await new Promise<void>((resolve) => running.server.close(() => resolve()));
}

beforeEach(async () => {
  await listen();
});

afterEach(async () => {
  for (const user of users) user.destroy();
  users = [];
  await shutdown();
});

/** A pretend person on a board, by link key. `index` makes each person edit differently. */
function join(key: string, name: string, seed: number, index: number) {
  const user = new SimulatedUser(`ws://localhost:${port}/ws`, key, name, seed, index);
  users.push(user);
  return user;
}

const copies = (people: SimulatedUser[]) => people.map((person) => person.doc);
const same = (docs: Y.Doc[]) => new Set(docs.map(snapshot)).size === 1;

/** What the copies look like, for the message of a failed wait. */
const report = (seed: number, people: SimulatedUser[]) => () =>
  `seed ${seed} (repeat with CONVERGENCE_SEED=${seed}):\n` +
  people
    .map(
      (p) =>
        `  ${p.name}: ${notesMap(p.doc).size} notes, ${p.synced ? 'connected' : 'not connected'}`,
    )
    .join('\n');

/**
 * Everyone is connected and has the same board; it stays that way for a moment (so nothing is
 * still on its way); and somebody who joins now, and so gets the board from the server, sees it too.
 */
async function expectConverged(seed: number, people: SimulatedUser[], key: string) {
  await waitFor(() => people.every((p) => p.synced) && same(copies(people)), 'everyone to agree', {
    timeoutMs: 15_000,
    describe: report(seed, people),
  });
  await sleep(150);
  expect(same(copies(people)), report(seed, people)()).toBe(true);

  const newcomer = join(key, 'newcomer', seed, 99);
  await waitFor(
    () => newcomer.synced && snapshot(newcomer.doc) === snapshot(people[0].doc),
    'a newcomer to get the same board from the server',
    { timeoutMs: 15_000, describe: report(seed, [...people, newcomer]) },
  );
}

describe.each(SEEDS)('seed %i', (seed) => {
  it('two simulated people editing at once end up with the same board', async () => {
    const { editKey } = await running.store.create();
    const [alice, bob] = [join(editKey, 'alice', seed, 0), join(editKey, 'bob', seed, 1)];
    await waitFor(() => alice.synced && bob.synced, 'both to connect');

    await Promise.all([alice.work(40), bob.work(40)]);

    await expectConverged(seed, [alice, bob], editKey);
    expect(readNotes(alice.doc).length).toBeGreaterThan(0);
  });

  it('four people, one of them offline for a while and one losing the connection', async () => {
    const { editKey } = await running.store.create();
    const people = ['p0', 'p1', 'p2', 'p3'].map((name, i) => join(editKey, name, seed, i));
    await waitFor(() => people.every((p) => p.synced), 'everyone to connect');
    await Promise.all(people.map((p) => p.work(10)));

    people[2].goOffline();
    const work = Promise.all(people.map((p) => p.work(25)));
    await sleep(40);
    people[3].dropConnection();
    await work;
    people[2].goOnline();

    await expectConverged(seed, people, editKey);
  });

  it('a person who comes back after a long time offline catches up', async () => {
    const { editKey } = await running.store.create();
    const away = join(editKey, 'away', seed, 0);
    const others = [join(editKey, 'p1', seed, 1), join(editKey, 'p2', seed, 2)];
    await waitFor(() => [away, ...others].every((p) => p.synced), 'everyone to connect');

    away.goOffline();
    await Promise.all([away.work(30), ...others.map((p) => p.work(30))]);
    away.goOnline();

    await expectConverged(seed, [away, ...others], editKey);
  });

  it('a server restart in the middle changes nothing for anyone', async () => {
    const { editKey } = await running.store.create();
    const people = [join(editKey, 'p0', seed, 0), join(editKey, 'p1', seed, 1)];
    await waitFor(() => people.every((p) => p.synced), 'everyone to connect');
    await Promise.all(people.map((p) => p.work(20)));

    // The old server saves everything and stops; a new one starts with the same database.
    const { store } = running;
    const oldPort = port;
    await shutdown();
    await waitFor(() => people.every((p) => !p.provider.wsconnected), 'people to notice');
    await Promise.all(people.map((p) => p.work(10))); // they keep working while the server is gone
    await listen(store, oldPort);
    await Promise.all(people.map((p) => p.work(10)));

    await expectConverged(seed, people, editKey);
  });

  it('what is saved in the database is the same board everyone sees', async () => {
    const { editKey } = await running.store.create();
    const access = await running.store.resolve(editKey);
    if (!access) throw new Error('board missing');
    const people = [join(editKey, 'p0', seed, 0), join(editKey, 'p1', seed, 1)];
    await waitFor(() => people.every((p) => p.synced), 'everyone to connect');
    await Promise.all(people.map((p) => p.work(30)));
    await expectConverged(seed, people, editKey);

    for (const user of users) user.destroy(); // everyone leaves: the board is saved one last time
    users = [];
    await waitFor(() => running.realtime.rooms.roomCount === 0, 'the board to be saved and freed', {
      timeoutMs: 10_000,
    });

    const saved = await running.store.load(access.boardId);
    expect(saved).not.toBeNull();
    const fromDatabase = new Y.Doc();
    Y.applyUpdate(fromDatabase, saved as Uint8Array);
    expect(snapshot(fromDatabase)).toBe(snapshot(people[0].doc));
  });

  it('a viewer sees the same board, and what a viewer tries to change never reaches anyone', async () => {
    const { editKey, viewKey } = await running.store.create();
    const editors = [join(editKey, 'p0', seed, 0), join(editKey, 'p1', seed, 1)];
    const viewer = join(viewKey, 'viewer', seed, 2);
    await waitFor(() => [...editors, viewer].every((p) => p.synced), 'everyone to connect');

    // The viewer edits their own copy anyway (as a hacked browser could) while the editors work.
    await Promise.all([...editors.map((p) => p.work(25)), viewer.work(25)]);

    await expectConverged(seed, editors, editKey);
    const ids = readNotes(editors[0].doc).map((n) => n.id);
    expect(ids.filter((id) => id.startsWith('viewer-'))).toEqual([]);
  });
});
