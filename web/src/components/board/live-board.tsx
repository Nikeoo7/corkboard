'use client';

import { useBoardDoc } from '@/lib/board/use-board-doc';
import { BoardView } from './board-view';

// Until Step 6 (share links), everyone who opens /board lands on the same shared board.
const DEMO_BOARD_ID = 'demo';

export function LiveBoard() {
  const board = useBoardDoc(DEMO_BOARD_ID);
  return <BoardView {...board} />;
}
