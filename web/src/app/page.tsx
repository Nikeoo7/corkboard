import Link from 'next/link';
import { ServerStatus } from '@/components/server-status';

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 px-4 py-24 text-center">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Corkboard</h1>
      <p className="max-w-xl text-lg text-zinc-600 dark:text-zinc-400">
        A real-time sticky-note board. Share a link, add notes together, and see each other&apos;s
        changes as they happen.
      </p>
      <Link
        href="/board"
        className="rounded-md bg-zinc-900 px-5 py-2.5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        Open the board
      </Link>
      <ServerStatus />
    </main>
  );
}
