'use client';

import type { BoardAccessInfo } from '@corkboard/shared';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { getBoardAccess } from '@/lib/board/boards-api';
import { useBoardDoc } from '@/lib/board/use-board-doc';
import { usePresence } from '@/lib/board/use-presence';
import { BoardView } from './board-view';

type Outcome = { kind: 'ready'; access: BoardAccessInfo } | { kind: 'missing' } | { kind: 'error' };

function Message({ children }: { children: ReactNode }) {
  return (
    <main className="flex h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      {children}
    </main>
  );
}

const linkButton =
  'rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300';

/**
 * Opens a board from the key in its link. It first asks the server what the link allows
 * (edit or view only), then connects.
 */
export function LiveBoard({ boardKey }: { boardKey: string }) {
  const [attempt, setAttempt] = useState(0);
  // The answer is stored together with which question it answers. "Still waiting" is then simply
  // "the stored answer is for an older question", with nothing to reset by hand.
  const question = `${boardKey}#${attempt}`;
  const [answer, setAnswer] = useState<{ question: string; outcome: Outcome } | null>(null);

  useEffect(() => {
    let active = true;
    getBoardAccess(boardKey).then(
      (access) => {
        if (active) {
          setAnswer({
            question,
            outcome: access ? { kind: 'ready', access } : { kind: 'missing' },
          });
        }
      },
      () => {
        if (active) setAnswer({ question, outcome: { kind: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [boardKey, question]);

  const outcome = answer?.question === question ? answer.outcome : null;

  if (!outcome) {
    return (
      <Message>
        <p className="text-zinc-500">Opening the board...</p>
      </Message>
    );
  }
  if (outcome.kind === 'missing') {
    return (
      <Message>
        <h1 className="text-2xl font-semibold">Board not found</h1>
        <p className="max-w-md text-zinc-600 dark:text-zinc-400">
          This link does not open a board. Check that the whole link was copied.
        </p>
        <Link href="/" className={linkButton}>
          Go to the home page
        </Link>
      </Message>
    );
  }
  if (outcome.kind === 'error') {
    return (
      <Message>
        <h1 className="text-2xl font-semibold">Could not reach the server</h1>
        <p className="max-w-md text-zinc-600 dark:text-zinc-400">
          Check that it is running, then try again.
        </p>
        <button type="button" className={linkButton} onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      </Message>
    );
  }
  return <ConnectedBoard boardKey={boardKey} access={outcome.access} />;
}

/** Only rendered once we know what the link allows, so the connection is made with the right mode. */
function ConnectedBoard({ boardKey, access }: { boardKey: string; access: BoardAccessInfo }) {
  const readOnly = access.mode === 'view';
  const { awareness, ...board } = useBoardDoc(boardKey, { readOnly });
  const presence = usePresence(awareness);
  const share =
    access.mode === 'edit' && access.viewKey
      ? { editKey: boardKey, viewKey: access.viewKey }
      : undefined;
  return <BoardView {...board} presence={presence} readOnly={readOnly} share={share} />;
}
