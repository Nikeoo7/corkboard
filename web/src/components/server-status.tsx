'use client';

import { useEffect, useState } from 'react';
import { SERVER_URL } from '@/lib/config';

type Status = 'checking' | 'online' | 'offline';

const LABEL: Record<Status, string> = {
  checking: 'Checking the server...',
  online: 'Server online',
  offline: 'Server offline. Is it running? Try: npm run dev',
};

const DOT: Record<Status, string> = {
  checking: 'bg-zinc-400',
  online: 'bg-emerald-500',
  offline: 'bg-red-500',
};

/** Asks the server's health route once and shows the answer. Proves the web app can reach the server. */
export function ServerStatus() {
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    let active = true;
    fetch(`${SERVER_URL}/api/health`)
      .then((res) => (res.ok ? 'online' : 'offline'))
      .catch(() => 'offline')
      .then((result) => {
        if (active) setStatus(result as Status);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <p
      role="status"
      className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <span className={`h-2.5 w-2.5 rounded-full ${DOT[status]}`} aria-hidden="true" />
      {LABEL[status]}
    </p>
  );
}
