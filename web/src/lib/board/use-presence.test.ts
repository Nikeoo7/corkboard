import { BOARD_WIDTH, PRESENCE_COLORS } from '@corkboard/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastProvider, remotePerson, resetProviders } from '@/test/fake-provider';
import { useBoardDoc } from './use-board-doc';
import { usePresence } from './use-presence';

beforeEach(() => {
  resetProviders();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

/** The board's connection and the presence on top of it, as the page uses them. */
function setup() {
  const view = renderHook(() => {
    const { awareness } = useBoardDoc('demo');
    return usePresence(awareness);
  });
  return { ...view, awareness: lastProvider().awareness };
}

const ada = { name: 'Ada', color: PRESENCE_COLORS[4], cursor: { x: 10, y: 20 } };

describe('usePresence: you', () => {
  it('gives you a guest name and a color, and tells the others', () => {
    const { result, awareness } = setup();

    expect(result.current.me?.name).toMatch(/^Guest \d{4}$/);
    expect(PRESENCE_COLORS).toContain(result.current.me?.color);
    expect(awareness.getLocalState()).toEqual({
      name: result.current.me?.name,
      color: result.current.me?.color,
      cursor: null,
    });
  });

  it('lets you change your name, and remembers it for next time', () => {
    const first = setup();
    act(() => first.result.current.rename('  Grace   Hopper '));

    expect(first.result.current.me?.name).toBe('Grace Hopper');
    expect(first.awareness.getLocalState()?.name).toBe('Grace Hopper');
    first.unmount();

    const second = setup();
    expect(second.result.current.me?.name).toBe('Grace Hopper');
    expect(second.result.current.me?.color).toBe(first.result.current.me?.color);
  });

  it('ignores a name that is empty once cleaned', () => {
    const { result } = setup();
    const before = result.current.me?.name;

    act(() => result.current.rename('  \u200B  '));

    expect(result.current.me?.name).toBe(before);
  });

  it('ignores broken saved details and starts as a new guest', () => {
    localStorage.setItem('corkboard:identity', '{"name": 5, "color": "red; x"}');
    const { result } = setup();
    expect(result.current.me?.name).toMatch(/^Guest \d{4}$/);

    localStorage.setItem('corkboard:identity', 'not json');
    const again = setup();
    expect(again.result.current.me?.name).toMatch(/^Guest \d{4}$/);
  });

  it('says you left when you leave the page', () => {
    const { unmount, awareness } = setup();
    expect(awareness.getLocalState()).not.toBeNull();

    unmount();

    expect(awareness.getLocalState()).toBeNull();
  });
});

describe('usePresence: other people', () => {
  it('lists them, and never lists you', () => {
    const { result, awareness } = setup();
    expect(result.current.peers).toEqual([]);

    const person = remotePerson(awareness);
    act(() => person.show(ada));

    expect(result.current.peers).toEqual([{ clientId: person.clientId, ...ada }]);
  });

  it('follows a person as they move', () => {
    const { result, awareness } = setup();
    const person = remotePerson(awareness);
    act(() => person.show(ada));

    act(() => person.show({ ...ada, cursor: { x: 300, y: 400 } }));

    expect(result.current.peers[0].cursor).toEqual({ x: 300, y: 400 });
  });

  it('drops a person who leaves', () => {
    const { result, awareness } = setup();
    const person = remotePerson(awareness);
    act(() => person.show(ada));

    act(() => person.leave());

    expect(result.current.peers).toEqual([]);
  });

  it('orders people the same way every time', () => {
    const { result, awareness } = setup();
    const first = remotePerson(awareness);
    const second = remotePerson(awareness);
    act(() => second.show({ ...ada, name: 'Second' }));
    act(() => first.show({ ...ada, name: 'First' }));

    const ids = result.current.peers.map((p) => p.clientId);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('does not trust what other browsers send', () => {
    const { result, awareness } = setup();
    const person = remotePerson(awareness);

    act(() =>
      person.show({
        name: '  Eve\u202E  ',
        color: 'url(javascript:alert(1))',
        cursor: { x: 1e9, y: 'oops' },
      }),
    );

    expect(result.current.peers).toEqual([
      { clientId: person.clientId, name: 'Eve', color: PRESENCE_COLORS[0], cursor: null },
    ]);
  });

  it('keeps the cursor inside the board', () => {
    const { result, awareness } = setup();
    const person = remotePerson(awareness);

    act(() => person.show({ ...ada, cursor: { x: 1e9, y: -5 } }));

    expect(result.current.peers[0].cursor).toEqual({ x: BOARD_WIDTH, y: 0 });
  });

  it('hides people who have not given a usable name', () => {
    const { result, awareness } = setup();
    act(() => remotePerson(awareness).show({}));
    act(() => remotePerson(awareness).show({ name: '   ' }));
    act(() => remotePerson(awareness).show('hello'));

    expect(result.current.peers).toEqual([]);
  });

  it('does not redraw because of your own mouse', () => {
    let draws = 0;
    const view = renderHook(() => {
      draws++;
      const { awareness } = useBoardDoc('demo');
      return usePresence(awareness);
    });
    const before = draws;
    const peersBefore = view.result.current.peers;

    act(() => view.result.current.setCursor({ x: 5, y: 5 }));

    expect(view.result.current.peers).toBe(peersBefore);
    expect(draws).toBe(before);
  });
});

describe('usePresence: your mouse', () => {
  it('sends the first position at once, rounded', () => {
    vi.useFakeTimers();
    const { result, awareness } = setup();

    act(() => result.current.setCursor({ x: 10.4, y: 20.6 }));

    expect(awareness.getLocalState()?.cursor).toEqual({ x: 10, y: 21 });
  });

  it('sends at most one update every 50 ms, and always the latest position', () => {
    vi.useFakeTimers();
    const { result, awareness } = setup();
    const seen: unknown[] = [];
    awareness.on('change', () => seen.push(awareness.getLocalState()?.cursor));

    act(() => {
      result.current.setCursor({ x: 1, y: 1 });
      result.current.setCursor({ x: 2, y: 2 });
      result.current.setCursor({ x: 3, y: 3 });
    });
    expect(seen).toEqual([{ x: 1, y: 1 }]); // the first went out; the rest wait

    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(seen).toEqual([
      { x: 1, y: 1 },
      { x: 3, y: 3 }, // the middle one was skipped on purpose
    ]);
  });

  it('can say the mouse left the board', () => {
    vi.useFakeTimers();
    const { result, awareness } = setup();
    act(() => result.current.setCursor({ x: 1, y: 1 }));
    act(() => {
      vi.advanceTimersByTime(100);
    });

    act(() => result.current.setCursor(null));

    expect(awareness.getLocalState()?.cursor).toBeNull();
  });

  it('sends nothing after you leave the page', () => {
    vi.useFakeTimers();
    const { result, unmount, awareness } = setup();
    const send = vi.spyOn(awareness, 'setLocalStateField');
    act(() => {
      result.current.setCursor({ x: 1, y: 1 });
      result.current.setCursor({ x: 2, y: 2 });
    });
    expect(send).toHaveBeenCalledTimes(1); // the second position is waiting for its turn

    unmount();
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(send).toHaveBeenCalledTimes(1); // and it was cancelled
  });
});
