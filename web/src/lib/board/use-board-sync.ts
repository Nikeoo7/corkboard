'use client';

import {
  boardReducer,
  initialBoard,
  serverMessageSchema,
  type ClientAction,
} from '@corkboard/shared';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { SERVER_URL } from '@/lib/config';
import { toWebSocketUrl } from './ws-url';

export type SyncStatus = 'connecting' | 'live' | 'offline';

const RETRY_FIRST_MS = 1000;
const RETRY_MAX_MS = 10_000;

/**
 * Keeps one board in sync with the server over a WebSocket.
 *
 * - Your own changes show on your screen at once, and are also sent to the server.
 * - Changes from other people arrive as messages and go through the same reducer.
 * - If the connection drops, it tries again, waiting longer each time (1s, 2s, 4s... up to 10s).
 *
 * This is the "plain WebSockets" version. See docs/websocket-limits.md for what it gets wrong.
 */
export function useBoardSync(boardId: string) {
  const [board, applyLocally] = useReducer(boardReducer, initialBoard);
  const [status, setStatus] = useState<SyncStatus>('connecting');
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let disposed = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      const socket = new WebSocket(toWebSocketUrl(SERVER_URL, boardId));
      socketRef.current = socket;

      socket.onopen = () => {
        attempt = 0;
        setStatus('live');
      };

      socket.onmessage = (event) => {
        let data: unknown;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return; // not JSON: ignore it
        }
        const message = serverMessageSchema.safeParse(data);
        if (!message.success) return; // not a message we know: ignore it

        if (message.data.type === 'snapshot') {
          // The server's version of the board replaces whatever this screen had.
          applyLocally({ type: 'replace', notes: message.data.notes });
        } else {
          applyLocally(message.data.action);
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        socketRef.current = null;
        setStatus('offline');
        const delay = Math.min(RETRY_FIRST_MS * 2 ** attempt, RETRY_MAX_MS);
        attempt += 1;
        retryTimer = setTimeout(() => {
          setStatus('connecting');
          connect();
        }, delay);
      };
    }

    connect();

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [boardId]);

  /** Applies a change on this screen right away, and sends it to the server if connected. */
  const dispatch = useCallback((action: ClientAction) => {
    applyLocally(action);
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'action', action }));
    }
  }, []);

  return { board, status, dispatch };
}
