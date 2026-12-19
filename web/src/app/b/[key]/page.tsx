import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LiveBoard } from '@/components/board/live-board';

// A board link is a secret: search engines must not index it.
export const metadata: Metadata = { title: 'Board', robots: { index: false, follow: false } };

function Loading() {
  return (
    <div className="flex h-screen items-center justify-center text-zinc-500">
      Loading the board...
    </div>
  );
}

// The link's key is only known when somebody visits, and the board makes random ids for each
// visitor. So both are read inside <Suspense>: the page shell is prerendered, the board is not.
async function BoardFromLink({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <LiveBoard boardKey={key} />;
}

export default function BoardPage({ params }: { params: Promise<{ key: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <BoardFromLink params={params} />
    </Suspense>
  );
}
