'use client';

import { useBoardSync } from '@/lib/board/use-board-sync';
import { BoardView } from './board-view';

// Until Step 6 (share links), everyone who opens /board lands on the same shared board.
const DEMO_BOARD_ID = 'demo';

export function LiveBoard() {
  const { board, status, dispatch } = useBoardSync(DEMO_BOARD_ID);
  return <BoardView board={board} status={status} dispatch={dispatch} />;
}
