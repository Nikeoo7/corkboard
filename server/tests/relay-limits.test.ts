/**
 * These tests show what is WRONG with relaying plain actions between browsers.
 * They pass today because they describe today's (broken) behavior. In Step 4 the sync is
 * replaced by Yjs and these tests are replaced by ones that expect everyone to agree.
 * See docs/websocket-limits.md.
 */
import type { BoardState, ClientAction, ServerMessage } from '@corkboard/shared';
import { boardReducer, createNote, initialBoard } from '@corkboard/shared';
import { describe, expect, it } from 'vitest';
import { RoomManager } from '../src/realtime/rooms';

/** A pretend browser: applies its own changes at once (like the real app), and applies what the server sends. */
function pretendBrowser(rooms: RoomManager, boardId: string) {
  let board: BoardState = initialBoard;
  const browser = {
    get notes() {
      return board.notes;
    },
    do(action: ClientAction) {
      board = boardReducer(board, action);
      rooms.receive(boardId, client, action);
    },
  };
  const client = {
    send(message: ServerMessage) {
      if (message.type === 'snapshot')
        board = boardReducer(board, { type: 'replace', notes: message.notes });
      else board = boardReducer(board, message.action);
    },
  };
  rooms.join(boardId, client);
  return browser;
}

describe('KNOWN LIMIT: plain relaying', () => {
  it('two people editing the same note at the same time end up looking at different boards', () => {
    const rooms = new RoomManager();
    const alice = pretendBrowser(rooms, 'r1');
    const bob = pretendBrowser(rooms, 'r1');
    alice.do({ type: 'add', note: createNote(0, 'n1') });

    // Both edit the note before either one has heard about the other's change.
    // Each screen applies its own edit at once; the messages cross on the way.
    const originalSend = rooms.receive.bind(rooms);
    const held: Array<() => void> = [];
    rooms.receive = (boardId, from, action) => held.push(() => originalSend(boardId, from, action));

    alice.do({ type: 'edit', id: 'n1', text: 'Alice was here' });
    bob.do({ type: 'edit', id: 'n1', text: 'Bob was here' });
    for (const deliver of held) deliver();

    // Alice's screen says Bob's text, Bob's screen says Alice's text. Nothing will fix it.
    expect(alice.notes[0].text).toBe('Bob was here');
    expect(bob.notes[0].text).toBe('Alice was here');
  });

  it('a person who was offline loses their changes when they reconnect', () => {
    const rooms = new RoomManager();
    const alice = pretendBrowser(rooms, 'r1');
    alice.do({ type: 'add', note: createNote(0, 'n1') });

    // Alice goes offline and keeps working: her screen changes, the server hears nothing.
    // (She is simulated by a board that only changes locally.)
    let offlineBoard = boardReducer(initialBoard, { type: 'add', note: createNote(0, 'n1') });
    offlineBoard = boardReducer(offlineBoard, { type: 'edit', id: 'n1', text: 'written offline' });
    expect(offlineBoard.notes[0].text).toBe('written offline');

    // She reconnects. The server sends the whole board, which replaces hers.
    const rejoin = pretendBrowser(rooms, 'r1');
    expect(rejoin.notes[0].text).toBe(''); // what the server has
    offlineBoard = boardReducer(offlineBoard, { type: 'replace', notes: rejoin.notes });

    expect(offlineBoard.notes[0].text).toBe(''); // her offline text is gone
  });

  it('a board is forgotten once everyone has left it', () => {
    const rooms = new RoomManager();
    const alice = { send: () => {} };
    rooms.join('r1', alice);
    rooms.receive('r1', alice, { type: 'add', note: createNote(0, 'n1') });
    rooms.leave('r1', alice);

    const bob = pretendBrowser(rooms, 'r1');

    expect(bob.notes).toEqual([]);
  });
});
