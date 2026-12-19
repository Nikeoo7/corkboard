import { BOARD_KEY_PATTERN, type BoardAccessInfo, type CreatedBoard } from '@corkboard/shared';
import { SERVER_URL } from '@/lib/config';

/** Makes a new board. Resolves with the keys of its edit link and its view-only link. */
export async function createBoard(): Promise<CreatedBoard> {
  const res = await fetch(`${SERVER_URL}/api/boards`, { method: 'POST', cache: 'no-store' });
  if (res.status === 429) throw new Error('Too many boards made from here. Try again later.');
  if (!res.ok) throw new Error('Could not make a board. Is the server running?');
  const body = (await res.json()) as Partial<CreatedBoard>;
  if (typeof body.editKey !== 'string' || typeof body.viewKey !== 'string') {
    throw new Error('The server sent a strange answer.');
  }
  return { editKey: body.editKey, viewKey: body.viewKey };
}

/**
 * Asks what a link allows: editing or only looking. Resolves with null when no board has this
 * key, and throws when the server cannot be reached (so the page can offer "Try again").
 */
export async function getBoardAccess(key: string): Promise<BoardAccessInfo | null> {
  if (!BOARD_KEY_PATTERN.test(key)) return null; // cannot be a real key: no need to ask
  const res = await fetch(`${SERVER_URL}/api/boards/${key}`, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`The server answered ${res.status}`);
  const body = (await res.json()) as Partial<BoardAccessInfo>;
  if (body.mode === 'edit' && typeof body.viewKey === 'string') {
    return { mode: 'edit', viewKey: body.viewKey };
  }
  if (body.mode === 'view') return { mode: 'view' };
  throw new Error('The server sent a strange answer.');
}
