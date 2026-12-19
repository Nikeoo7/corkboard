import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBoard, getBoardAccess } from './boards-api';

const KEY = 'A'.repeat(22);

function answer(status: number, body?: unknown) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createBoard', () => {
  it('asks the server for a new board and returns both keys', async () => {
    const fetchMock = answer(201, { editKey: 'e'.repeat(22), viewKey: 'v'.repeat(22) });

    const keys = await createBoard();

    expect(keys).toEqual({ editKey: 'e'.repeat(22), viewKey: 'v'.repeat(22) });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/boards$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  });

  it('explains when too many boards were made', async () => {
    answer(429, { error: { message: 'Too many requests' } });

    await expect(createBoard()).rejects.toThrow(/too many/i);
  });

  it('explains when the server fails', async () => {
    answer(500);

    await expect(createBoard()).rejects.toThrow(/could not make a board/i);
  });

  it('refuses a strange answer', async () => {
    answer(201, { hello: 'world' });

    await expect(createBoard()).rejects.toThrow();
  });
});

describe('getBoardAccess', () => {
  it('returns edit mode with the view key', async () => {
    const fetchMock = answer(200, { mode: 'edit', viewKey: 'v'.repeat(22) });

    expect(await getBoardAccess(KEY)).toEqual({ mode: 'edit', viewKey: 'v'.repeat(22) });
    expect(fetchMock.mock.calls[0][0]).toMatch(new RegExp(`/api/boards/${KEY}$`));
  });

  it('returns view mode', async () => {
    answer(200, { mode: 'view' });

    expect(await getBoardAccess(KEY)).toEqual({ mode: 'view' });
  });

  it('returns null when no board has this key', async () => {
    answer(404, { error: { message: 'Board not found' } });

    expect(await getBoardAccess(KEY)).toBeNull();
  });

  it('does not even ask the server about something that cannot be a key', async () => {
    const fetchMock = answer(200, { mode: 'view' });

    expect(await getBoardAccess('board-1')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws when the server fails, so the page can offer to try again', async () => {
    answer(503);

    await expect(getBoardAccess(KEY)).rejects.toThrow();
  });

  it('throws when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(getBoardAccess(KEY)).rejects.toThrow();
  });
});
