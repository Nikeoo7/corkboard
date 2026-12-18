import type { Metadata } from 'next';
import { LiveBoard } from '@/components/board/live-board';

export const metadata: Metadata = { title: 'Board' };

export default function BoardPage() {
  return <LiveBoard />;
}
