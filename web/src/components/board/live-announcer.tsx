import type { Peer } from '@corkboard/shared';
import { useState } from 'react';
import { describeChanges, type BoardSnapshot } from '@/lib/board/announce';

/**
 * Says out loud (to screen readers only) when somebody joins or leaves and when notes are added or
 * deleted. It stays quiet until the board has loaded, so opening a board with 40 notes does not
 * read out "note added" 40 times.
 */
export function LiveAnnouncer({
  peers,
  count,
  enabled,
}: {
  peers: Peer[];
  count: number;
  enabled: boolean;
}) {
  const peerKey = peers.map((p) => `${p.clientId}:${p.name}`).join('|');
  const [seen, setSeen] = useState<{ key: string; count: number; snapshot: BoardSnapshot }>({
    key: peerKey,
    count,
    snapshot: { peers, count },
  });
  const [message, setMessage] = useState('');

  // Comparing with what was seen last time, while drawing, is the way React advises for this.
  if (seen.key !== peerKey || seen.count !== count) {
    const now: BoardSnapshot = { peers, count };
    setSeen({ key: peerKey, count, snapshot: now });
    if (enabled) {
      const text = describeChanges(seen.snapshot, now);
      if (text) setMessage(text);
    }
  }

  return (
    <div aria-live="polite" aria-atomic="true" data-testid="announcer" className="sr-only">
      {message}
    </div>
  );
}
