import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBoard } from '@/lib/board/boards-api';
import { CreateBoardButton } from './create-board-button';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/board/boards-api', () => ({ createBoard: vi.fn() }));
const create = vi.mocked(createBoard);

beforeEach(() => {
  push.mockReset();
  create.mockReset();
});

describe('CreateBoardButton', () => {
  it('makes a board and goes to its edit link', async () => {
    const user = userEvent.setup();
    create.mockResolvedValue({ editKey: 'E'.repeat(22), viewKey: 'V'.repeat(22) });
    render(<CreateBoardButton />);

    await user.click(screen.getByRole('button', { name: 'Create a board' }));

    expect(push).toHaveBeenCalledWith(`/b/${'E'.repeat(22)}`);
  });

  it('shows what went wrong, and lets you try again', async () => {
    const user = userEvent.setup();
    create.mockRejectedValueOnce(new Error('Could not make a board.'));
    render(<CreateBoardButton />);

    await user.click(screen.getByRole('button', { name: 'Create a board' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not make a board.');
    expect(screen.getByRole('button', { name: 'Create a board' })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });

  it('cannot be pressed twice while the board is being made', async () => {
    const user = userEvent.setup();
    create.mockReturnValue(new Promise(() => undefined));
    render(<CreateBoardButton />);

    await user.click(screen.getByRole('button', { name: 'Create a board' }));

    expect(screen.getByRole('button', { name: 'Making your board...' })).toBeDisabled();
    expect(create).toHaveBeenCalledTimes(1);
  });
});
