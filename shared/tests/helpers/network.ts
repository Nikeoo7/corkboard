import * as Y from 'yjs';
import {
  createRandom,
  randomEdit,
  seedForPerson,
  snapshot,
  notesMap,
  type Random,
} from '../../src/index';

/** Marks an update that arrived from somebody else, so it is not sent on again as "mine". */
const FROM_NETWORK = Symbol('from-network');

interface Update {
  from: number;
  data: Uint8Array;
}

export interface SimulationOptions {
  /** How many people share the board. */
  people?: number;
  rounds?: number;
  /** How many changes each online person makes in one round. */
  editsPerRound?: number;
  /** Chance that a person drops offline at the start of a round (they come back a few rounds later). */
  offlineChance?: number;
  /** Chance that a message is delivered twice. */
  duplicateChance?: number;
  /** Chance that a message is held back to a later round. */
  delayChance?: number;
  /** Whether people also undo and redo their own changes. */
  undo?: boolean;
}

export interface SimulationResult {
  docs: Y.Doc[];
  /** Every update ever made, in the order it was made. */
  allUpdates: Uint8Array[];
  /** What happened, in order. Print it when a test fails. */
  log: string[];
}

/**
 * Several people edit their own copy of one board at the same time, over a bad network: messages
 * arrive in any order, late, twice, or not until someone comes back online. At the end the network
 * heals and everything still undelivered is delivered. Everything is decided by the seed.
 */
export function simulate(seed: number, options: SimulationOptions = {}): SimulationResult {
  const {
    people = 4,
    rounds = 8,
    editsPerRound = 5,
    offlineChance = 0.15,
    duplicateChance = 0.2,
    delayChance = 0.3,
    undo = true,
  } = options;

  const network: Random = createRandom(seed); // decides what the network does
  // Yjs picks a random id for every copy, and that id decides how two people's simultaneous typing
  // at the same spot is ordered. Fixing the ids makes the same seed give the very same board.
  const docs = Array.from({ length: people }, (_, i) => {
    const doc = new Y.Doc();
    doc.clientID = seedForPerson(seed, i) + 1;
    return doc;
  });
  const randoms = docs.map((_, i) => createRandom(seedForPerson(seed, i)));
  const undoManagers = docs.map((doc) => new Y.UndoManager(notesMap(doc)));
  const outbox: Update[][] = docs.map(() => []);
  const allUpdates: Uint8Array[] = [];
  const log: string[] = [];

  docs.forEach((doc, i) => {
    doc.on('update', (data: Uint8Array, origin: unknown) => {
      if (origin === FROM_NETWORK) return;
      outbox[i].push({ from: i, data });
      allUpdates.push(data);
    });
  });

  const offlineUntil = docs.map(() => -1); // the round when each person is back online
  let inTransit: Array<{ to: number; data: Uint8Array }> = [];

  const isOnline = (person: number, round: number) => round >= offlineUntil[person];

  function deliver(item: { to: number; data: Uint8Array }) {
    Y.applyUpdate(docs[item.to], item.data, FROM_NETWORK);
  }

  for (let round = 0; round < rounds; round++) {
    // Some people lose their connection for a few rounds.
    docs.forEach((_, i) => {
      if (isOnline(i, round) && network.chance(offlineChance)) {
        offlineUntil[i] = round + 1 + network.int(3);
        log.push(`round ${round}: person ${i} goes offline until round ${offlineUntil[i]}`);
      }
    });

    // Everybody (online or not) keeps working on their own copy.
    docs.forEach((doc, i) => {
      for (let k = 0; k < editsPerRound; k++) {
        const what = randomEdit(doc, randoms[i], `p${i}`, {
          undo: undo ? undoManagers[i] : undefined,
        });
        log.push(`round ${round}: ${what}`);
      }
    });

    // Online people send what they have made (including anything saved up while offline).
    docs.forEach((_, i) => {
      if (!isOnline(i, round)) return;
      for (const update of outbox[i].splice(0)) {
        docs.forEach((__, to) => {
          if (to === i) return;
          inTransit.push({ to, data: update.data });
          if (network.chance(duplicateChance)) inTransit.push({ to, data: update.data });
        });
      }
    });

    // Deliver in a random order. Some messages are held back, and anything for an offline person waits.
    const stillWaiting: typeof inTransit = [];
    for (const item of network.shuffle(inTransit)) {
      if (!isOnline(item.to, round) || network.chance(delayChance)) stillWaiting.push(item);
      else deliver(item);
    }
    inTransit = stillWaiting;
  }

  // The network heals: everybody is online, and everything that is left is delivered.
  docs.forEach((_, i) => {
    for (const update of outbox[i].splice(0)) {
      docs.forEach((__, to) => {
        if (to !== i) inTransit.push({ to, data: update.data });
      });
    }
  });
  for (const item of network.shuffle(inTransit)) deliver(item);

  return { docs, allUpdates, log };
}

/** Shows how far apart copies are, for a failure message: the number of notes in each. */
export function describeDifferences(docs: Y.Doc[]): string {
  return docs.map((doc, i) => `person ${i}: ${notesMap(doc).size} notes`).join(', ');
}

export const allEqual = (docs: Y.Doc[]) => new Set(docs.map(snapshot)).size === 1;
