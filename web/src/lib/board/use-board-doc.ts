'use client';

import {
  addNote,
  createNote,
  editNoteText,
  moveNote,
  notesMap,
  raiseNote,
  readNotes,
  recolorNote,
  removeNote,
  type NoteColor,
} from '@corkboard/shared';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Awareness } from 'y-protocols/awareness';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { SERVER_URL } from '@/lib/config';
import { toWebSocketUrl } from './ws-url';

export type SyncStatus = 'connecting' | 'live' | 'offline';

/** Everything a person can do to the board. Each one changes the shared document. */
export interface BoardActions {
  /** Adds a note. Returns its id, or null when nothing was added (view-only, or the board is full). */
  add(): string | null;
  move(id: string, x: number, y: number): void;
  editText(id: string, text: string): void;
  recolor(id: string, color: NoteColor): void;
  raise(id: string): void;
  remove(id: string): void;
  undo(): void;
  redo(): void;
}

/** This browser's copy of the board: the Yjs document, an undo history, and the notes as plain data. */
function createSession() {
  const doc = new Y.Doc();
  // Undo only tracks changes made on this screen, never changes that arrive from other people.
  const undo = new Y.UndoManager(notesMap(doc));

  let notes = readNotes(doc);
  // "Who is here" (names, colors, mouse positions). It is made with the connection and removed with it.
  let awareness: Awareness | null = null;
  const listeners = new Set<() => void>();
  notesMap(doc).observeDeep(() => {
    notes = readNotes(doc);
    for (const listener of listeners) listener();
  });

  return {
    doc,
    undo,
    getNotes: () => notes,
    getAwareness: () => awareness,
    setAwareness(next: Awareness | null) {
      awareness = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Connects to a board and keeps it in sync.
 *
 * The Yjs document lives in this browser. Your changes go into it at once (so the screen reacts
 * immediately) and y-websocket sends them to the server. Changes from other people arrive the same
 * way and are merged in, in whatever order they come. If the connection drops, you keep working,
 * and everything is merged when it comes back.
 */
export function useBoardDoc(boardKey: string, { readOnly = false }: { readOnly?: boolean } = {}) {
  const [session] = useState(createSession);
  const notes = useSyncExternalStore(session.subscribe, session.getNotes, session.getNotes);
  const [status, setStatus] = useState<SyncStatus>('connecting');
  const awareness = useSyncExternalStore(
    session.subscribe,
    session.getAwareness,
    session.getAwareness,
  );
  const [loaded, setLoaded] = useState(false); // true once the board has been received at least once
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // The connection.
  useEffect(() => {
    // The awareness is made here, next to the connection, because it runs a timer that must be
    // stopped when the connection is closed.
    const presence = new Awareness(session.doc);
    const provider = new WebsocketProvider(toWebSocketUrl(SERVER_URL), boardKey, session.doc, {
      awareness: presence,
    });
    session.setAwareness(presence);
    const onStatus = (event: { status: string }) => {
      setStatus(
        event.status === 'connected'
          ? 'live'
          : event.status === 'connecting'
            ? 'connecting'
            : 'offline',
      );
    };
    const onSync = (isSynced: boolean) => {
      if (isSynced) setLoaded(true);
    };
    provider.on('status', onStatus);
    provider.on('sync', onSync);
    return () => {
      provider.off('status', onStatus);
      provider.off('sync', onSync);
      provider.destroy();
      presence.destroy();
      session.setAwareness(null);
    };
  }, [session, boardKey]);

  // Undo and redo: the buttons, and Ctrl/Cmd + Z, Shift + Z or Y.
  useEffect(() => {
    if (readOnly) return; // a view-only visitor changes nothing, so there is nothing to undo
    const { undo } = session;
    const refresh = () => {
      setCanUndo(undo.canUndo());
      setCanRedo(undo.canRedo());
    };
    undo.on('stack-item-added', refresh);
    undo.on('stack-item-popped', refresh);
    undo.on('stack-cleared', refresh);

    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault(); // also replaces the browser's own undo inside a note
        if (event.shiftKey) undo.redo();
        else undo.undo();
      } else if (key === 'y') {
        event.preventDefault();
        undo.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      undo.off('stack-item-added', refresh);
      undo.off('stack-item-popped', refresh);
      undo.off('stack-cleared', refresh);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [session, readOnly]);

  const actions = useMemo<BoardActions>(() => {
    const { doc, undo } = session;
    // A view-only link does nothing here, and the server ignores edits from it as well. Doing
    // nothing in the browser too keeps a viewer's screen from drifting away from the real board.
    if (readOnly) {
      const nothing = () => undefined;
      return {
        add: () => null,
        move: nothing,
        editText: nothing,
        recolor: nothing,
        raise: nothing,
        remove: nothing,
        undo: nothing,
        redo: nothing,
      };
    }
    return {
      add: () => {
        const note = createNote(session.getNotes().length);
        return addNote(doc, note) ? note.id : null;
      },
      move: (id, x, y) => moveNote(doc, id, x, y),
      editText: (id, text) => editNoteText(doc, id, text),
      recolor: (id, color) => recolorNote(doc, id, color),
      raise: (id) => raiseNote(doc, id),
      remove: (id) => removeNote(doc, id),
      undo: () => {
        undo.undo();
      },
      redo: () => {
        undo.redo();
      },
    };
  }, [session, readOnly]);

  return { notes, status, loaded, canUndo, canRedo, actions, awareness };
}
