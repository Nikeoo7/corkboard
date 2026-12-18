'use client';

import { useBoardDoc } from '@/lib/board/use-board-doc';
import { usePresence } from '@/lib/board/use-presence';
import { BoardView } from './board-view';

// Until Step 6 (share links), everyone who opens /board lands on the same shared board.
const DEMO_BOARD_ID = 'demo';

export function LiveBoard() {
  const { awareness, ...board } = useBoardDoc(DEMO_BOARD_ID);
  const presence = usePresence(awareness);
  return <BoardView {...board} presence={presence} />;
}
