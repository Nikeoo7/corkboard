import { createNote } from '@corkboard/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardSync } from './use-board-sync';

/** A pretend WebSocket that the test controls by hand. */
class FakeWebSocket {
  static readonly OPEN = 1;
  static instances: FakeWebSocket[] = [];

  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.drop();
  }

  // --- helpers for the test ---
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  receive(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) });
  }

  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
}

const latest = () => FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
const note = createNote(0, 'n1');

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useBoardSync', () => {
  it('connects to the board and reports when it is live', () => {
    const { result } = renderHook(() => useBoardSync('demo'));

    expect(latest().url).toBe('ws://localhost:4100/ws?board=demo');
    expect(result.current.status).toBe('connecting');

    act(() => latest().open());
    expect(result.current.status).toBe('live');
  });

  it('shows the board the server sends, and then changes from other people', () => {
    const { result } = renderHook(() => useBoardSync('demo'));
    act(() => latest().open());

    act(() => latest().receive({ type: 'snapshot', notes: [note] }));
    expect(result.current.board.notes).toEqual([note]);

    act(() => latest().receive({ type: 'action', action: { type: 'edit', id: 'n1', text: 'hi' } }));
    expect(result.current.board.notes[0].text).toBe('hi');
  });

  it('applies your own change at once and sends it to the server', () => {
    const { result } = renderHook(() => useBoardSync('demo'));
    act(() => latest().open());

    act(() => result.current.dispatch({ type: 'add', note }));

    expect(result.current.board.notes).toEqual([note]);
    expect(latest().sent).toEqual([
      JSON.stringify({ type: 'action', action: { type: 'add', note } }),
    ]);
  });

  it('ignores messages it does not understand', () => {
    const { result } = renderHook(() => useBoardSync('demo'));
    act(() => latest().open());
    act(() => latest().receive({ type: 'snapshot', notes: [note] }));

    act(() => latest().receive('not json at all'));
    act(() => latest().receive({ type: 'snapshot', notes: [{ id: 'broken' }] }));
    act(() => latest().receive({ type: 'action', action: { type: 'replace', notes: [] } }));

    expect(result.current.board.notes).toEqual([note]);
  });

  it('tries again after the connection drops, waiting longer each time', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useBoardSync('demo'));
    act(() => latest().open());

    act(() => latest().drop());
    expect(result.current.status).toBe('offline');
    expect(FakeWebSocket.instances).toHaveLength(1);

    act(() => vi.advanceTimersByTime(1000)); // first retry after 1s
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(result.current.status).toBe('connecting');

    act(() => latest().drop()); // fails again without ever opening
    act(() => vi.advanceTimersByTime(1999));
    expect(FakeWebSocket.instances).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1)); // second retry after 2s
    expect(FakeWebSocket.instances).toHaveLength(3);
  });

  it('KNOWN LIMIT: changes made while offline are lost when the connection comes back', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useBoardSync('demo'));
    act(() => latest().open());
    act(() => latest().receive({ type: 'snapshot', notes: [note] }));

    act(() => latest().drop());
    act(() => result.current.dispatch({ type: 'edit', id: 'n1', text: 'written offline' }));
    expect(result.current.board.notes[0].text).toBe('written offline');
    expect(latest().sent).toEqual([]); // nothing could be sent

    act(() => vi.advanceTimersByTime(1000));
    act(() => latest().open());
    act(() => latest().receive({ type: 'snapshot', notes: [note] })); // the server's copy wins

    expect(result.current.status).toBe('live');
    expect(result.current.board.notes[0].text).toBe('');
  });

  it('closes the connection when the page leaves, and does not try again', () => {
    vi.useFakeTimers();
    const { unmount } = renderHook(() => useBoardSync('demo'));
    act(() => latest().open());

    unmount();
    act(() => vi.advanceTimersByTime(60_000));

    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(latest().readyState).toBe(3);
  });
});
