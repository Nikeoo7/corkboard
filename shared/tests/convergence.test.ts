/**
 * Convergence: however messages are delayed, reordered or repeated, and however long people were
 * offline, everyone must end up with exactly the same board.
 *
 * Each test runs with several seeds. The seed decides every random choice, so a failure is repeated
 * by running that seed again:  CONVERGENCE_SEED=17 npm test -w shared
 * More seeds (CI uses 100):   CONVERGENCE_SEEDS=100 npm test -w shared
 */
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  NOTE_COLORS,
  NOTE_HEIGHT,
  NOTE_WIDTH,
  createRandom,
  readNotes,
  seedList,
  snapshot,
} from '../src/index';
import { allEqual, describeDifferences, simulate } from './helpers/network';

const SEEDS = seedList(process.env, 10);

/** The failure message: the seed to replay, and where the copies differ. */
function why(seed: number, docs: Y.Doc[]) {
  return `seed ${seed} (replay with CONVERGENCE_SEED=${seed}): ${describeDifferences(docs)}`;
}

describe('the random generator', () => {
  it('gives the same numbers for the same seed, and different ones for another', () => {
    const stream = (seed: number) => {
      const random = createRandom(seed);
      return Array.from({ length: 5 }, () => random.next());
    };

    expect(stream(1)).toEqual(stream(1));
    expect(stream(1)).not.toEqual(stream(2));
  });

  it('stays in range', () => {
    const random = createRandom(7);
    for (let i = 0; i < 1000; i++) {
      const value = random.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(random.int(5)).toBeLessThan(5);
    }
  });

  it('shuffles without losing or repeating anything', () => {
    const shuffled = createRandom(3).shuffle([1, 2, 3, 4, 5, 6, 7, 8]);

    expect([...shuffled].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('seedList', () => {
  it('runs the default number of seeds', () => {
    expect(seedList({}, 3)).toEqual([1, 2, 3]);
  });

  it('runs as many seeds as asked', () => {
    expect(seedList({ CONVERGENCE_SEEDS: '5' }, 3)).toEqual([1, 2, 3, 4, 5]);
  });

  it('replays one seed', () => {
    expect(seedList({ CONVERGENCE_SEED: '17', CONVERGENCE_SEEDS: '5' }, 3)).toEqual([17]);
  });

  it('ignores nonsense', () => {
    expect(seedList({ CONVERGENCE_SEEDS: 'many' }, 2)).toEqual([1, 2]);
    expect(seedList({ CONVERGENCE_SEEDS: '-4' }, 2)).toEqual([1, 2]);
  });
});

describe('the simulation itself', () => {
  it('really makes changes', () => {
    const { docs, allUpdates } = simulate(1);

    expect(allUpdates.length).toBeGreaterThan(20);
    expect(readNotes(docs[0]).length).toBeGreaterThan(0);
  });

  it('repeats exactly for the same seed', () => {
    const first = simulate(5);
    const second = simulate(5);

    expect(first.log).toEqual(second.log);
    expect(snapshot(first.docs[0])).toBe(snapshot(second.docs[0]));
  });

  it('gives different boards for different seeds', () => {
    expect(snapshot(simulate(1).docs[0])).not.toBe(snapshot(simulate(2).docs[0]));
  });

  it('would notice copies that differ', () => {
    const { docs } = simulate(1);
    const stranger = new Y.Doc();

    expect(allEqual([docs[0], stranger])).toBe(false);
  });
});

describe.each(SEEDS)('seed %i', (seed) => {
  it('two people end up with the same board', () => {
    const { docs } = simulate(seed, { people: 2 });

    expect(allEqual(docs), why(seed, docs)).toBe(true);
  });

  it('four people end up with the same board', () => {
    const { docs } = simulate(seed, { people: 4 });

    expect(allEqual(docs), why(seed, docs)).toBe(true);
  });

  it('a person who was offline for a long time catches up', () => {
    const { docs } = simulate(seed, { people: 3, rounds: 12, offlineChance: 0.5 });

    expect(allEqual(docs), why(seed, docs)).toBe(true);
  });

  it('copes with many repeated and late messages', () => {
    const { docs } = simulate(seed, { duplicateChance: 0.8, delayChance: 0.8 });

    expect(allEqual(docs), why(seed, docs)).toBe(true);
  });

  it('converges with undo and redo mixed in', () => {
    const { docs } = simulate(seed, { undo: true, editsPerRound: 8 });

    expect(allEqual(docs), why(seed, docs)).toBe(true);
  });

  it('gives a newcomer the same board, however they get it', () => {
    const { docs, allUpdates } = simulate(seed);
    const expected = snapshot(docs[0]);

    // Way 1: replay every update ever made, in a random order.
    const replayed = new Y.Doc();
    for (const update of createRandom(seed).shuffle(allUpdates)) Y.applyUpdate(replayed, update);
    // Way 2: ask somebody for "everything I am missing".
    const asked = new Y.Doc();
    Y.applyUpdate(asked, Y.encodeStateAsUpdate(docs[1], Y.encodeStateVector(asked)));
    // Way 3: receive somebody's whole board in one piece.
    const copied = new Y.Doc();
    Y.applyUpdate(copied, Y.encodeStateAsUpdate(docs[2]));

    expect(snapshot(replayed), why(seed, [replayed])).toBe(expected);
    expect(snapshot(asked), why(seed, [asked])).toBe(expected);
    expect(snapshot(copied), why(seed, [copied])).toBe(expected);
  });

  it('keeps every note on the board, with a real color, once merged', () => {
    const { docs } = simulate(seed);

    for (const note of readNotes(docs[0])) {
      expect(note.x).toBeGreaterThanOrEqual(0);
      expect(note.x).toBeLessThanOrEqual(BOARD_WIDTH - NOTE_WIDTH);
      expect(note.y).toBeGreaterThanOrEqual(0);
      expect(note.y).toBeLessThanOrEqual(BOARD_HEIGHT - NOTE_HEIGHT);
      expect(NOTE_COLORS).toContain(note.color);
    }
  });

  it('is the same after saving and reloading the board (what the server does)', () => {
    const { docs } = simulate(seed);

    const reloaded = new Y.Doc();
    Y.applyUpdate(reloaded, Y.encodeStateAsUpdate(docs[0]));

    expect(snapshot(reloaded)).toBe(snapshot(docs[0]));
  });
});
