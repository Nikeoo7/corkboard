import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBoardAccess } from '@/lib/board/boards-api';
import { lastProvider, providers, resetProviders } from '@/test/fake-provider';
import { LiveBoard } from './live-board';

vi.mock('@/lib/board/boards-api', () => ({ getBoardAccess: vi.fn() }));
const access = vi.mocked(getBoardAccess);

const KEY = 'E'.repeat(22);
const VIEW_KEY = 'V'.repeat(22);

beforeEach(() => {
  resetProviders();
  access.mockReset();
  localStorage.clear();
});

describe('LiveBoard', () => {
  it('waits for the server before connecting', async () => {
    access.mockReturnValue(new Promise(() => undefined)); // never answers

    render(<LiveBoard boardKey={KEY} />);

    expect(screen.getByText('Opening the board...')).toBeInTheDocument();
    expect(providers()).toHaveLength(0);
  });

  it('opens an edit link with the editing tools and a Share button', async () => {
    access.mockResolvedValue({ mode: 'edit', viewKey: VIEW_KEY });

    render(<LiveBoard boardKey={KEY} />);

    expect(await screen.findByRole('button', { name: 'Add note' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
    expect(lastProvider().room).toBe(KEY);
  });

  it('opens a view link without editing tools and without Share', async () => {
    access.mockResolvedValue({ mode: 'view' });

    render(<LiveBoard boardKey={VIEW_KEY} />);

    expect(await screen.findByText('View only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add note' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    expect(lastProvider().room).toBe(VIEW_KEY);
  });

  it('says so when no board has this key, and does not connect', async () => {
    access.mockResolvedValue(null);

    render(<LiveBoard boardKey={KEY} />);

    expect(await screen.findByRole('heading', { name: 'Board not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    expect(providers()).toHaveLength(0);
  });

  it('offers to try again when the server cannot be reached', async () => {
    const user = userEvent.setup();
    access.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ mode: 'view' });

    render(<LiveBoard boardKey={KEY} />);
    expect(
      await screen.findByRole('heading', { name: 'Could not reach the server' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('View only')).toBeInTheDocument();
    expect(access).toHaveBeenCalledTimes(2);
  });

  it('shows a board that was received while connected', async () => {
    access.mockResolvedValue({ mode: 'edit', viewKey: VIEW_KEY });
    render(<LiveBoard boardKey={KEY} />);
    await screen.findByRole('button', { name: 'Add note' });

    act(() => lastProvider().emit('sync', true));

    await waitFor(() => expect(screen.getByText(/The board is empty/)).toBeInTheDocument());
  });
});
