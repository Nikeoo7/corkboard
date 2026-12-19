import { addNote, createNote } from '@corkboard/shared';
import { act, fireEvent, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { lastProvider, providers, resetProviders } from '@/test/fake-provider';
import { useBoardDoc } from './use-board-doc';

beforeEach(() => {
  resetProviders();
});

function setup() {
  const view = renderHook(() => useBoardDoc('demo'));
  return { ...view, provider: lastProvider() };
}

describe('useBoardDoc: connection', () => {
  it('connects to the sync endpoint with the board id', () => {
    const { provider } = setup();

    expect(provider.url).toBe('ws://localhost:4100/ws');
    expect(provider.room).toBe('demo');
  });

  it('reports the connection status', () => {
    const { result, provider } = setup();
    expect(result.current.status).toBe('connecting');

    act(() => provider.emit('status', { status: 'connected' }));
    expect(result.current.status).toBe('live');

    act(() => provider.emit('status', { status: 'disconnected' }));
    expect(result.current.status).toBe('offline');

    act(() => provider.emit('status', { status: 'connecting' }));
    expect(result.current.status).toBe('connecting');
  });

  it('knows when the board has arrived, and remembers it after a disconnect', () => {
    const { result, provider } = setup();
    expect(result.current.loaded).toBe(false);

    act(() => provider.emit('sync', true));
    expect(result.current.loaded).toBe(true);

    act(() => provider.emit('sync', false));
    expect(result.current.loaded).toBe(true);
  });

  it('disconnects when the page is left', () => {
    const { unmount, provider } = setup();

    unmount();

    expect(provider.destroyed).toBe(true);
  });

  it('gives the connection a "who is here" object, and stops it when the page is left', () => {
    const { result, unmount, provider } = setup();
    expect(result.current.awareness).toBe(provider.awareness);
    const stopped = vi.fn();
    provider.awareness.on('destroy', stopped);

    unmount();

    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('keeps one board when the page redraws', () => {
    const { rerender } = setup();
    rerender();
    expect(providers()).toHaveLength(1);
  });
});

describe('useBoardDoc: changing the board', () => {
  it('adds, edits, moves, recolors, raises and removes notes', () => {
    const { result } = setup();

    act(() => {
      result.current.actions.add();
    });
    act(() => {
      result.current.actions.add();
    });
    expect(result.current.notes).toHaveLength(2);
    const [first, second] = result.current.notes;

    act(() => result.current.actions.editText(first.id, 'hello'));
    act(() => result.current.actions.move(first.id, 300, 200));
    act(() => result.current.actions.recolor(first.id, 'green'));
    expect(result.current.notes.find((n) => n.id === first.id)).toMatchObject({
      text: 'hello',
      x: 300,
      y: 200,
      color: 'green',
    });

    act(() => result.current.actions.raise(first.id));
    expect(result.current.notes.map((n) => n.id)).toEqual([second.id, first.id]);

    act(() => result.current.actions.remove(second.id));
    expect(result.current.notes.map((n) => n.id)).toEqual([first.id]);
  });

  it('shows changes that arrive from other people', () => {
    const { result, provider } = setup();
    const them = new Y.Doc();
    let update: Uint8Array = new Uint8Array();
    them.on('update', (u: Uint8Array) => (update = u));
    addNote(them, { ...createNote(0, 'theirs'), text: 'from someone else' });

    act(() => Y.applyUpdate(provider.doc, update, 'remote'));

    expect(result.current.notes).toMatchObject([{ id: 'theirs', text: 'from someone else' }]);
  });
});

describe('useBoardDoc: undo', () => {
  it('undoes and redoes your own changes', () => {
    const { result } = setup();
    expect(result.current.canUndo).toBe(false);

    act(() => {
      result.current.actions.add();
    });
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.actions.undo());
    expect(result.current.notes).toHaveLength(0);
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.actions.redo());
    expect(result.current.notes).toHaveLength(1);
  });

  it('never undoes what other people did', () => {
    const { result, provider } = setup();
    const them = new Y.Doc();
    let update: Uint8Array = new Uint8Array();
    them.on('update', (u: Uint8Array) => (update = u));
    addNote(them, createNote(0, 'theirs'));

    act(() => Y.applyUpdate(provider.doc, update, 'remote'));

    expect(result.current.notes).toHaveLength(1);
    expect(result.current.canUndo).toBe(false);
  });

  it('answers Ctrl+Z and Ctrl+Shift+Z', () => {
    const { result } = setup();
    act(() => {
      result.current.actions.add();
    });

    act(() => {
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    });
    expect(result.current.notes).toHaveLength(0);

    act(() => {
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    });
    expect(result.current.notes).toHaveLength(1);
  });
});

describe('useBoardDoc: add returns the new note', () => {
  it('returns the id of the note it added', () => {
    const { result } = setup();
    let id: string | null = null;

    act(() => {
      id = result.current.actions.add();
    });

    expect(id).not.toBeNull();
    expect(result.current.notes.map((n) => n.id)).toEqual([id]);
  });
});

describe('useBoardDoc: view-only', () => {
  function viewer() {
    const view = renderHook(() => useBoardDoc('demo', { readOnly: true }));
    return { ...view, provider: lastProvider() };
  }

  it('changes nothing, and add says nothing was added', () => {
    const { result } = viewer();
    let id: string | null = 'unset';

    act(() => {
      id = result.current.actions.add();
      result.current.actions.move('x', 1, 1);
      result.current.actions.editText('x', 'hi');
      result.current.actions.remove('x');
    });

    expect(id).toBeNull();
    expect(result.current.notes).toEqual([]);
  });

  it('does not answer Ctrl+Z', () => {
    const { result, provider } = viewer();
    act(() => {
      addNote(provider.doc, createNote(0, 'n1'));
    });

    act(() => {
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    });

    expect(result.current.notes).toHaveLength(1);
    expect(result.current.canUndo).toBe(false);
  });

  it('still shows what other people do', () => {
    const { result, provider } = viewer();

    act(() => {
      addNote(provider.doc, createNote(0, 'n1'));
    });

    expect(result.current.notes).toHaveLength(1);
  });
});
