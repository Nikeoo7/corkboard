import { createRandom, notesMap, randomEdit, seedForPerson, type Random } from '@corkboard/shared';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { sleep } from './wait';

/**
 * A pretend person at a browser: their own copy of the board, a real y-websocket connection to
 * the real server, and a random but repeatable way of editing. The same seed and index give the
 * same sequence of edits (how those edits interleave with other people's still depends on timing).
 */
export class SimulatedUser {
  readonly doc = new Y.Doc();
  readonly provider: WebsocketProvider;
  readonly undo: Y.UndoManager;
  private readonly random: Random;

  constructor(
    serverUrl: string,
    boardKey: string,
    readonly name: string,
    seed: number,
    index: number,
  ) {
    // A fixed id (Yjs would pick a random one), so the same seed edits the same way every time.
    this.doc.clientID = seedForPerson(seed, index) + 1;
    this.random = createRandom(seedForPerson(seed, index));
    this.undo = new Y.UndoManager(notesMap(this.doc));
    // disableBc: in a browser, tabs also share changes directly; here everything must go through the server.
    this.provider = new WebsocketProvider(serverUrl, boardKey, this.doc, { disableBc: true });
  }

  get synced() {
    return this.provider.synced && this.provider.wsconnected;
  }

  /** Makes some edits, a few milliseconds apart (so other people's edits arrive in between). */
  async work(edits: number, maxPauseMs = 3) {
    for (let i = 0; i < edits; i++) {
      randomEdit(this.doc, this.random, this.name, { maxNotes: 25, undo: this.undo });
      await sleep(this.random.int(maxPauseMs + 1));
    }
  }

  /** Loses the connection on purpose and stays away. Edits made now are kept for later. */
  goOffline() {
    this.provider.disconnect();
  }

  goOnline() {
    this.provider.connect();
  }

  /** The connection breaks suddenly (a lost wifi signal). The client reconnects by itself. */
  dropConnection() {
    this.provider.ws?.close();
  }

  destroy() {
    this.provider.destroy();
  }
}
