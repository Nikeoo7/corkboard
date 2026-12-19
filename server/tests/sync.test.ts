/**
 * End-to-end: real y-websocket clients (the same library the browser uses) talking to the real server.
 * This is the Yjs answer to everything in docs/websocket-limits.md.
 */
import type { AddressInfo } from 'node:net';
import {
  addNote,
  createNote,
  editNoteText,
  moveNote,
  readNotes,
  removeNote,
} from '@corkboard/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { createServer } from '../src/server';

let running: ReturnType<typeof createServer>;
let port: number;
let providers: WebsocketProvider[] = [];
const keys = new Map<string, { editKey: string; viewKey: string }>();

beforeEach(async () => {
  running = createServer();
  await new Promise<void>((resolve) => running.server.listen(0, resolve));
  port = (running.server.address() as AddressInfo).port;
  keys.clear();
});

afterEach(async () => {
  for (const provider of providers) provider.destroy();
  providers = [];
  await running.realtime.close();
  await new Promise<void>((resolve) => running.server.close(() => resolve()));
});

/** The keys of a board, made the first time a test mentions its label. */
async function board(label: string) {
  let found = keys.get(label);
  if (!found) {
    found = await running.store.create();
    keys.set(label, found);
  }
  return found;
}

/** A pretend browser: its own document, connected to a board (by label), by edit link or view link. */
async function person(label: string, link: 'editKey' | 'viewKey' = 'editKey') {
  const key = (await board(label))[link];
  const doc = new Y.Doc();
  // disableBc: in a browser, tabs also share changes directly; here everything must go through the server.
  const provider = new WebsocketProvider(`ws://localhost:${port}/ws`, key, doc, {
    disableBc: true,
  });
  providers.push(provider);
  return { doc, provider };
}

async function until(condition: () => boolean, what: string, timeoutMs = 3000) {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const synced = (...people: Array<Awaited<ReturnType<typeof person>>>) =>
  until(() => people.every((p) => p.provider.synced), 'everyone to connect and sync');

const same = (a: Y.Doc, b: Y.Doc) => JSON.stringify(readNotes(a)) === JSON.stringify(readNotes(b));

describe('two people on one board', () => {
  it("see each other's changes, and a latecomer gets the whole board", async () => {
    const alice = await person('t1');
    const bob = await person('t1');
    await synced(alice, bob);

    addNote(alice.doc, { ...createNote(0, 'n1'), text: 'hello' });
    await until(() => readNotes(bob.doc).length === 1, 'Bob to see the note');
    moveNote(bob.doc, 'n1', 400, 300);
    await until(() => readNotes(alice.doc)[0]?.x === 400, 'Alice to see it move');

    const carol = await person('t1');
    await synced(carol);
    await until(() => same(carol.doc, alice.doc), 'Carol to catch up');
    expect(readNotes(carol.doc)[0]).toMatchObject({ id: 'n1', text: 'hello', x: 400, y: 300 });
  });

  it("keep both people's words when they type in the same note at the same time", async () => {
    const alice = await person('t2');
    const bob = await person('t2');
    await synced(alice, bob);
    addNote(alice.doc, createNote(0, 'n1'));
    await until(() => readNotes(bob.doc).length === 1, 'Bob to see the note');

    // No waiting between the two: each types before hearing from the other.
    editNoteText(alice.doc, 'n1', 'Alice was here');
    editNoteText(bob.doc, 'n1', 'Bob was here');

    await until(
      () => same(alice.doc, bob.doc) && readNotes(alice.doc)[0].text.includes('Bob'),
      'both screens to agree',
    );
    const text = readNotes(alice.doc)[0].text;
    expect(text).toContain('Alice was here');
    expect(text).toContain('Bob was here');
  });

  it('keep everything done while one of them was offline', async () => {
    const alice = await person('t3');
    const bob = await person('t3');
    await synced(alice, bob);
    addNote(alice.doc, createNote(0, 'shared'));
    await until(() => readNotes(bob.doc).length === 1, 'Bob to see the note');

    bob.provider.disconnect();
    await until(() => !bob.provider.wsconnected, 'Bob to go offline');
    addNote(bob.doc, createNote(1, 'written-offline'));
    editNoteText(bob.doc, 'shared', 'Bob, offline');
    addNote(alice.doc, createNote(2, 'meanwhile'));

    bob.provider.connect();
    await until(
      () => same(alice.doc, bob.doc) && readNotes(alice.doc).length === 3,
      'both to be back in step',
    );
    expect(
      readNotes(alice.doc)
        .map((n) => n.id)
        .sort(),
    ).toEqual(['meanwhile', 'shared', 'written-offline']);
    expect(readNotes(alice.doc).find((n) => n.id === 'shared')?.text).toBe('Bob, offline');
  });

  it('bring the board back after the server restarts, because boards are saved', async () => {
    const alice = await person('t4');
    await synced(alice);
    addNote(alice.doc, { ...createNote(0, 'n1'), text: 'still here' });
    await until(() => readNotes(alice.doc).length === 1, 'the note to exist');

    // A restart: the old server saves everything and stops; a new one starts with the same database.
    const old = running;
    await old.realtime.close();
    await new Promise<void>((resolve) => old.server.close(() => resolve()));
    await until(() => !alice.provider.wsconnected, 'Alice to notice');
    running = createServer({ store: old.store });
    await new Promise<void>((resolve) => running.server.listen(port, resolve));

    await until(() => alice.provider.synced, 'Alice to reconnect', 8000);
    const bob = await person('t4');
    await synced(bob);
    await until(() => readNotes(bob.doc).length === 1, 'Bob to see the restored board');
    expect(readNotes(bob.doc)[0]).toMatchObject({ id: 'n1', text: 'still here' });
  }, 15000);

  it('still has the board after everyone left and came back later', async () => {
    const alice = await person('t6');
    await synced(alice);
    addNote(alice.doc, { ...createNote(0, 'n1'), text: 'kept' });
    await until(() => readNotes(alice.doc).length === 1, 'the note to exist');
    alice.provider.destroy();
    await until(() => running.realtime.rooms.roomCount === 0, 'the board to be saved and freed');

    const bob = await person('t6');
    await synced(bob);

    await until(() => readNotes(bob.doc).length === 1, 'Bob to see the saved board');
    expect(readNotes(bob.doc)[0].text).toBe('kept');
  });

  it('agree that a deleted note is gone, even if someone edited it at the same moment', async () => {
    const alice = await person('t5');
    const bob = await person('t5');
    await synced(alice, bob);
    addNote(alice.doc, createNote(0, 'n1'));
    await until(() => readNotes(bob.doc).length === 1, 'Bob to see the note');

    removeNote(alice.doc, 'n1');
    editNoteText(bob.doc, 'n1', 'too late');

    await until(
      () => readNotes(alice.doc).length === 0 && readNotes(bob.doc).length === 0,
      'the note to vanish for both',
    );
  });
});

describe('who is here', () => {
  it('shows each person to the others, follows changes, and forgets people who leave', async () => {
    const alice = await person('p1');
    const bob = await person('p1');
    await synced(alice, bob);

    alice.provider.awareness.setLocalState({ name: 'Ada', color: '#2563eb', cursor: null });
    const aliceId = alice.doc.clientID;
    await until(
      () => bob.provider.awareness.getStates().get(aliceId)?.name === 'Ada',
      'Bob to see Ada',
    );

    alice.provider.awareness.setLocalStateField('cursor', { x: 40, y: 50 });
    await until(
      () => bob.provider.awareness.getStates().get(aliceId)?.cursor?.x === 40,
      "Bob to see Ada's mouse",
    );

    alice.provider.disconnect();
    await until(() => !bob.provider.awareness.getStates().has(aliceId), 'Bob to see that Ada left');
  });

  it('shows a latecomer who is already on the board', async () => {
    const alice = await person('p2');
    await synced(alice);
    alice.provider.awareness.setLocalState({ name: 'Ada', color: '#2563eb', cursor: null });

    const carol = await person('p2');
    await synced(carol);

    await until(
      () => carol.provider.awareness.getStates().get(alice.doc.clientID)?.name === 'Ada',
      'Carol to see Ada',
    );
  });

  it('keeps boards separate', async () => {
    const alice = await person('p3');
    const bob = await person('p4');
    await synced(alice, bob);
    alice.provider.awareness.setLocalState({ name: 'Ada', color: '#2563eb', cursor: null });

    // Give a wrongly-delivered message time to arrive, then check that nothing did.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(bob.provider.awareness.getStates().has(alice.doc.clientID)).toBe(false);
  });
});

describe('view-only links', () => {
  it('show the board live, but ignore anything a viewer tries to change', async () => {
    const editor = await person('v1');
    const viewer = await person('v1', 'viewKey');
    await synced(editor, viewer);
    addNote(editor.doc, { ...createNote(0, 'n1'), text: 'look' });
    await until(() => readNotes(viewer.doc).length === 1, 'the viewer to see the note');

    // A hacked browser that edits its own copy and sends it anyway.
    addNote(viewer.doc, createNote(1, 'sneaky'));
    editNoteText(viewer.doc, 'n1', 'defaced');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(readNotes(editor.doc).map((n) => [n.id, n.text])).toEqual([['n1', 'look']]);
  });

  it('do not let a viewer push changes in when they reconnect either', async () => {
    const editor = await person('v2');
    const viewer = await person('v2', 'viewKey');
    await synced(editor, viewer);
    viewer.provider.disconnect();
    await until(() => !viewer.provider.wsconnected, 'the viewer to go offline');
    addNote(viewer.doc, createNote(0, 'sneaky'));

    viewer.provider.connect();
    await until(() => viewer.provider.synced, 'the viewer to reconnect');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(readNotes(editor.doc)).toEqual([]);
  });

  it('still show viewers on the board', async () => {
    const editor = await person('v3');
    const viewer = await person('v3', 'viewKey');
    await synced(editor, viewer);

    viewer.provider.awareness.setLocalState({ name: 'Visitor', color: '#2563eb', cursor: null });

    await until(
      () => editor.provider.awareness.getStates().get(viewer.doc.clientID)?.name === 'Visitor',
      'the editor to see the visitor',
    );
  });
});
