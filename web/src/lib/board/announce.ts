import type { Peer } from '@corkboard/shared';

/** What a screen reader needs to know about the board, kept small so it is easy to compare. */
export interface BoardSnapshot {
  peers: Array<Pick<Peer, 'clientId' | 'name'>>;
  count: number;
}

const list = (names: string[]) => names.join(', ');

/**
 * A short sentence about what changed between two moments, or '' when nothing worth saying did.
 * Renames and mouse moves are left out on purpose: they would only make noise.
 */
export function describeChanges(before: BoardSnapshot, after: BoardSnapshot): string {
  const sentences: string[] = [];

  const beforeIds = new Set(before.peers.map((p) => p.clientId));
  const afterIds = new Set(after.peers.map((p) => p.clientId));
  const joined = after.peers.filter((p) => !beforeIds.has(p.clientId)).map((p) => p.name);
  const left = before.peers.filter((p) => !afterIds.has(p.clientId)).map((p) => p.name);
  if (joined.length > 0) sentences.push(`${list(joined)} joined.`);
  if (left.length > 0) sentences.push(`${list(left)} left.`);

  if (after.count !== before.count) {
    const noun = after.count === 1 ? 'note' : 'notes';
    const what = after.count > before.count ? 'Note added.' : 'Note deleted.';
    sentences.push(`${what} ${after.count} ${noun}.`);
  }

  return sentences.join(' ');
}
