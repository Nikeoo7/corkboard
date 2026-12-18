import type { ClientAction, ServerMessage } from '@corkboard/shared';
import { createNote } from '@corkboard/shared';
import { describe, expect, it } from 'vitest';
import { RoomManager, type Client } from '../src/realtime/rooms';

function fakeClient() {
  const received: ServerMessage[] = [];
  const client: Client = { send: (message) => received.push(message) };
  return { client, received };
}

const add = (id: string): ClientAction => ({ type: 'add', note: createNote(0, id) });

describe('RoomManager', () => {
  it('sends an empty board to the first person who joins', () => {
    const rooms = new RoomManager();
    const a = fakeClient();

    rooms.join('r1', a.client);

    expect(a.received).toEqual([{ type: 'snapshot', notes: [] }]);
  });

  it('passes an action on to everyone else, but not back to the sender', () => {
    const rooms = new RoomManager();
    const a = fakeClient();
    const b = fakeClient();
    rooms.join('r1', a.client);
    rooms.join('r1', b.client);

    rooms.receive('r1', a.client, add('n1'));

    expect(b.received.at(-1)).toEqual({ type: 'action', action: add('n1') });
    expect(a.received).toHaveLength(1); // only its own snapshot
  });

  it('gives a late joiner the board as it is now', () => {
    const rooms = new RoomManager();
    const a = fakeClient();
    rooms.join('r1', a.client);
    rooms.receive('r1', a.client, add('n1'));
    rooms.receive('r1', a.client, { type: 'edit', id: 'n1', text: 'hello' });

    const late = fakeClient();
    rooms.join('r1', late.client);

    const snapshot = late.received[0];
    expect(snapshot.type).toBe('snapshot');
    if (snapshot.type === 'snapshot') {
      expect(snapshot.notes).toHaveLength(1);
      expect(snapshot.notes[0].text).toBe('hello');
    }
  });

  it('keeps rooms apart', () => {
    const rooms = new RoomManager();
    const a = fakeClient();
    const other = fakeClient();
    rooms.join('r1', a.client);
    rooms.join('r2', other.client);

    rooms.receive('r1', a.client, add('n1'));

    expect(other.received).toHaveLength(1); // only its snapshot
  });

  it('does not pass on actions that change nothing', () => {
    const rooms = new RoomManager();
    const a = fakeClient();
    const b = fakeClient();
    rooms.join('r1', a.client);
    rooms.join('r1', b.client);

    rooms.receive('r1', a.client, { type: 'remove', id: 'does-not-exist' });

    expect(b.received).toHaveLength(1);
  });

  it('ignores actions from someone who is not in the room', () => {
    const rooms = new RoomManager();
    const a = fakeClient();
    const stranger = fakeClient();
    rooms.join('r1', a.client);

    rooms.receive('r1', stranger.client, add('n1'));

    expect(a.received).toHaveLength(1);
  });

  it('drops an empty room, so the memory is freed', () => {
    const rooms = new RoomManager();
    const a = fakeClient();
    rooms.join('r1', a.client);
    expect(rooms.roomCount).toBe(1);

    rooms.leave('r1', a.client);

    expect(rooms.roomCount).toBe(0);
  });
});
