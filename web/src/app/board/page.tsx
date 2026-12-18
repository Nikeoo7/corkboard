import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LiveBoard } from '@/components/board/live-board';

export const metadata: Metadata = { title: 'Board' };

export default function BoardPage() {
  // The board creates a random id for this visitor's copy of the document. Next.js will not
  // freeze a random value into a prerendered page (everyone would share it), so the board
  // sits inside <Suspense>: the page shell is prerendered, and the board is rendered per visit.
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center text-zinc-500">
          Loading the board...
        </div>
      }
    >
      <LiveBoard />
    </Suspense>
  );
}
