import * as Y from 'yjs';
import {
  addNote,
  editNoteText,
  moveNote,
  notesMap,
  raiseNote,
  readNotes,
  recolorNote,
  removeNote,
} from './board-doc.js';
import { createNote } from './geometry.js';
import { BOARD_HEIGHT, BOARD_WIDTH, NOTE_COLORS } from './types.js';

/*
 * Helpers for tests with "simulated people": a random number generator that gives the same numbers
 * for the same seed, and a function that makes one random change to a board. A failing test
 * prints its seed, and running that seed again repeats the same changes.
 */

/** Random numbers that depend only on the seed. */
export interface Random {
  /** A number from 0 up to (not including) 1. */
  next(): number;
  /** A whole number from 0 up to (not including) `limit`. */
  int(limit: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** A new array with the same items in a random order. */
  shuffle<T>(items: readonly T[]): T[];
}

/** The "mulberry32" generator: tiny, fast, and the same on every machine. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (limit: number) => Math.floor(next() * limit);
  return {
    next,
    int,
    chance: (probability) => next() < probability,
    pick: (items) => items[int(items.length)],
    shuffle: (items) => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}

/**
 * Which seeds a test run should use. `CONVERGENCE_SEED=17` replays one seed. `CONVERGENCE_SEEDS=50`
 * runs seeds 1 to 50. With neither, it runs seeds 1 to `defaultCount`.
 */
export function seedList(env: Record<string, string | undefined>, defaultCount: number): number[] {
  const one = Number(env.CONVERGENCE_SEED);
  if (env.CONVERGENCE_SEED && Number.isInteger(one)) return [one];
  const count = Number(env.CONVERGENCE_SEEDS);
  const total = Number.isInteger(count) && count > 0 ? count : defaultCount;
  return Array.from({ length: total }, (_, i) => i + 1);
}

/** The seed for one simulated person, so every person in a run behaves differently but repeatably. */
export function seedForPerson(runSeed: number, personIndex: number): number {
  return runSeed * 7919 + personIndex;
}

// Pieces of text with the awkward cases built in: new lines, accents, other scripts, emoji.
const SNIPPETS = ['alpha', 'beta ', 'to do', '\n', 'é', '日本語', '\u{1F642}', '  ', 'x', '!'];

/** A random small change to some text: add something, cut something out, or replace it all. */
function changeText(text: string, random: Random): string {
  const letters = Array.from(text); // by character, so an emoji is never cut in half
  const roll = random.next();
  if (letters.length === 0 || roll < 0.5) {
    letters.splice(random.int(letters.length + 1), 0, random.pick(SNIPPETS));
  } else if (roll < 0.85) {
    const start = random.int(letters.length);
    letters.splice(start, 1 + random.int(Math.min(6, letters.length - start)));
  } else {
    return random.pick(SNIPPETS) + random.pick(SNIPPETS);
  }
  return letters.join('');
}

export interface RandomEditOptions {
  /** Stop adding notes at this many (a simulated board should not hit the real limit). */
  maxNotes?: number;
  /** When given, the person also sometimes undoes or redoes their own changes. */
  undo?: Y.UndoManager;
}

/**
 * Makes one random change to a board, the way a person might: add a note, type, move, recolor,
 * bring to front, delete (or undo/redo). Returns a short description, handy for debugging.
 */
export function randomEdit(
  doc: Y.Doc,
  random: Random,
  person: string,
  { maxNotes = 30, undo }: RandomEditOptions = {},
): string {
  const notes = readNotes(doc);
  const roll = random.next();

  if (undo && roll < 0.06) {
    if (random.chance(0.7)) {
      undo.undo();
      return 'undo';
    }
    undo.redo();
    return 'redo';
  }

  if (notes.length === 0 || (notes.length < maxNotes && roll < 0.25)) {
    const id = `${person}-${random.int(1_000_000_000).toString(36)}`;
    const note = {
      ...createNote(notes.length, id),
      x: random.int(BOARD_WIDTH),
      y: random.int(BOARD_HEIGHT),
      color: random.pick(NOTE_COLORS),
    };
    addNote(doc, note);
    return `${person} adds ${id}`;
  }

  const target = random.pick(notes);
  if (roll < 0.6) {
    editNoteText(doc, target.id, changeText(target.text, random));
    return `${person} types in ${target.id}`;
  }
  if (roll < 0.78) {
    // Sometimes beyond the edge of the board: the board must pull the note back in.
    moveNote(
      doc,
      target.id,
      random.int(BOARD_WIDTH + 400) - 200,
      random.int(BOARD_HEIGHT + 400) - 200,
    );
    return `${person} moves ${target.id}`;
  }
  if (roll < 0.86) {
    recolorNote(doc, target.id, random.pick(NOTE_COLORS));
    return `${person} recolors ${target.id}`;
  }
  if (roll < 0.93) {
    raiseNote(doc, target.id);
    return `${person} raises ${target.id}`;
  }
  removeNote(doc, target.id);
  return `${person} deletes ${target.id}`;
}

/** The same value with every object's keys in alphabetical order, so that key order never matters. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, inner]) => [key, sortKeys(inner)]),
    );
  }
  return value;
}

/**
 * The whole board as one string, for comparing two copies. It includes the raw stored values and
 * the notes as the app reads them, so two copies are "the same" only if both views agree.
 * Keys are sorted first: the order a copy happened to store things in is not part of the board
 * (it depends on which updates arrived first).
 */
export function snapshot(doc: Y.Doc): string {
  return JSON.stringify({ stored: sortKeys(notesMap(doc).toJSON()), notes: readNotes(doc) });
}
