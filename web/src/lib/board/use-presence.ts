'use client';

import {
  PRESENCE_COLORS,
  cleanName,
  isPresenceColor,
  sanitizePresence,
  type Cursor,
  type Peer,
  type PresenceColor,
} from '@corkboard/shared';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Awareness } from 'y-protocols/awareness';

/** Who you are on the board. Only you and the people you meet see it; the server does not keep it. */
export interface Identity {
  name: string;
  color: PresenceColor;
}

/** What the board needs to show other people. */
export interface Presence {
  /** You. null for a moment on the very first screen, before your details are ready. */
  me: Identity | null;
  /** Everyone else on the board right now, never you. */
  peers: Peer[];
  rename(name: string): void;
  /** Tells the others where your mouse is (board coordinates), or null when it left the board. */
  setCursor(cursor: Cursor | null): void;
}

// ---------------------------------------------------------------------------------------------
// You

const STORAGE_KEY = 'corkboard:identity';

function randomGuest(): Identity {
  return {
    name: `Guest ${1000 + Math.floor(Math.random() * 9000)}`,
    color: PRESENCE_COLORS[Math.floor(Math.random() * PRESENCE_COLORS.length)],
  };
}

/** Your saved name and color if you chose them before, otherwise a new random guest. */
function loadIdentity(): Identity {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof saved === 'object' && saved !== null) {
      const { name, color } = saved as Record<string, unknown>;
      const cleaned = typeof name === 'string' ? cleanName(name) : '';
      if (cleaned !== '' && isPresenceColor(color)) return { name: cleaned, color };
    }
  } catch {
    // Storage is blocked or the saved data is broken: carry on with a new guest.
  }
  return randomGuest();
}

/** Holds your identity. It is only saved once you choose a name, so two tabs start as two guests. */
function createIdentityStore() {
  let identity: Identity | null = null;
  const listeners = new Set<() => void>();

  return {
    getSnapshot(): Identity {
      identity ??= loadIdentity();
      return identity;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    rename(name: string) {
      identity = { ...(identity ?? loadIdentity()), name };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
      } catch {
        // Not saved, but the new name still works until the page is closed.
      }
      for (const listener of listeners) listener();
    },
  };
}

// While the page is being built on the server there is no browser storage, so there is no "you" yet.
const noIdentity = () => null;

// ---------------------------------------------------------------------------------------------
// Everyone else

interface Changes {
  added: number[];
  updated: number[];
  removed: number[];
}

/** The other people, as safe data. What they sent is checked here, because anyone could send anything. */
function readPeers(awareness: Awareness): Peer[] {
  const peers: Peer[] = [];
  for (const [clientId, raw] of awareness.getStates()) {
    if (clientId === awareness.clientID) continue;
    const state = sanitizePresence(raw);
    if (state) peers.push({ clientId, ...state });
  }
  return peers.sort((a, b) => a.clientId - b.clientId);
}

const NO_PEERS: Peer[] = [];
const NO_PEERS_STORE = { getSnapshot: () => NO_PEERS, subscribe: () => () => {} };

function createPeerStore(awareness: Awareness | null) {
  if (!awareness) return NO_PEERS_STORE;
  const live = awareness;

  let peers = readPeers(live);
  const listeners = new Set<() => void>();

  const onChange = ({ added, updated, removed }: Changes) => {
    // Our own mouse moving is a change too, but it changes nothing about the others.
    const others = [...added, ...updated, ...removed].filter((id) => id !== live.clientID);
    if (others.length === 0) return;
    peers = readPeers(live);
    for (const listener of listeners) listener();
  };

  return {
    getSnapshot: () => peers,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) {
        peers = readPeers(live); // catch up on anything that changed before we started listening
        live.on('change', onChange);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) live.off('change', onChange);
      };
    },
  };
}

// ---------------------------------------------------------------------------------------------

const CURSOR_INTERVAL_MS = 50; // at most 20 mouse updates a second

/**
 * Shares who you are and where your mouse is with everyone on the board, and reports who else is
 * here. It uses Yjs "awareness": small temporary details that travel through the same connection
 * as the board but are never stored in the board.
 */
export function usePresence(awareness: Awareness | null): Presence {
  const [identityStore] = useState(createIdentityStore);
  const me = useSyncExternalStore<Identity | null>(
    identityStore.subscribe,
    identityStore.getSnapshot,
    noIdentity,
  );

  // A new connection (for example a different board) gets a fresh list of people.
  const peerStore = useMemo(() => createPeerStore(awareness), [awareness]);
  const peers = useSyncExternalStore(
    peerStore.subscribe,
    peerStore.getSnapshot,
    peerStore.getSnapshot,
  );

  // Tell the others who you are (and again if you change your name).
  useEffect(() => {
    if (!awareness || !me) return;
    awareness.setLocalState({
      cursor: null,
      ...awareness.getLocalState(),
      name: me.name,
      color: me.color,
    });
  }, [awareness, me]);

  // Tell the others you are gone when you leave the page.
  useEffect(() => {
    if (!awareness) return;
    return () => awareness.setLocalState(null);
  }, [awareness]);

  // The mouse moves far more often than anyone needs to hear about it: send at most one update
  // every 50 ms, and always the latest position.
  const throttle = useRef<{
    lastSent: number;
    timer: ReturnType<typeof setTimeout> | null;
    pending: Cursor | null;
  }>({ lastSent: 0, timer: null, pending: null });

  useEffect(() => {
    const state = throttle.current;
    return () => {
      if (state.timer !== null) clearTimeout(state.timer);
      state.timer = null;
    };
  }, [awareness]);

  const setCursor = useCallback(
    (cursor: Cursor | null) => {
      if (!awareness) return;
      const state = throttle.current;
      state.pending = cursor && { x: Math.round(cursor.x), y: Math.round(cursor.y) };
      if (state.timer !== null) return; // an update is already booked and will carry this position

      const send = () => {
        state.timer = null;
        state.lastSent = Date.now();
        awareness.setLocalStateField('cursor', state.pending);
      };
      const wait = CURSOR_INTERVAL_MS - (Date.now() - state.lastSent);
      if (wait <= 0) send();
      else state.timer = setTimeout(send, wait);
    },
    [awareness],
  );

  const rename = useCallback(
    (name: string) => {
      const cleaned = cleanName(name);
      if (cleaned !== '') identityStore.rename(cleaned);
    },
    [identityStore],
  );

  return { me, peers, rename, setCursor };
}
