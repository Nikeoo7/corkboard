import { boardReducer, createNote, initialBoard, MAX_NOTES } from '@corkboard/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useReducer } from 'react';
import { describe, expect, it } from 'vitest';
import type { SyncStatus } from '@/lib/board/use-board-sync';
import { BoardView } from './board-view';

/** Keeps the board in plain local state, so these tests need no server. */
function Board({ status = 'live' }: { status?: SyncStatus }) {
  const [board, dispatch] = useReducer(boardReducer, initialBoard);
  return <BoardView board={board} status={status} dispatch={dispatch} />;
}

async function addNote(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Add note' }));
}

describe('BoardView', () => {
  it('starts empty and says so', () => {
    render(<Board />);

    expect(screen.getByText(/The board is empty/)).toBeInTheDocument();
    expect(screen.getByText('0 notes')).toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  it('adds notes and counts them', async () => {
    const user = userEvent.setup();
    render(<Board />);

    await addNote(user);
    expect(screen.getByText('1 note')).toBeInTheDocument();
    expect(screen.queryByText(/The board is empty/)).not.toBeInTheDocument();

    await addNote(user);
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText('2 notes')).toBeInTheDocument();
  });

  it('lets you write in a note', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await addNote(user);

    await user.type(screen.getByRole('textbox', { name: 'Note text' }), 'Buy milk');

    expect(screen.getByRole('textbox', { name: 'Note text' })).toHaveValue('Buy milk');
  });

  it('keeps the text of each note separate', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await addNote(user);
    await addNote(user);

    const [first, second] = screen.getAllByRole('textbox', { name: 'Note text' });
    await user.type(first, 'one');
    await user.type(second, 'two');

    expect(first).toHaveValue('one');
    expect(second).toHaveValue('two');
  });

  it('changes the color of one note only', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await addNote(user);
    await addNote(user);

    const [first, second] = screen.getAllByRole('article');
    const secondColor = second.getAttribute('data-color');
    await user.click(within(first).getByRole('button', { name: 'Green' }));

    expect(first).toHaveAttribute('data-color', 'green');
    expect(within(first).getByRole('button', { name: 'Green' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(second).toHaveAttribute('data-color', secondColor);
  });

  it('deletes a note', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await addNote(user);
    await addNote(user);
    await user.type(screen.getAllByRole('textbox', { name: 'Note text' })[1], 'keep me');

    await user.click(
      within(screen.getAllByRole('article')[0]).getByRole('button', { name: 'Delete note' }),
    );

    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Note text' })).toHaveValue('keep me');
  });

  it('shows whether the board is live', () => {
    const { rerender } = render(<Board status="live" />);
    expect(screen.getByRole('status')).toHaveTextContent('Live');

    rerender(<Board status="offline" />);
    expect(screen.getByRole('status')).toHaveTextContent('Offline');
  });

  it('stops offering new notes when the board is full', () => {
    const notes = Array.from({ length: MAX_NOTES }, (_, i) => createNote(i, `n${i}`));
    render(<BoardView board={{ notes }} status="live" dispatch={() => {}} />);

    expect(screen.getByRole('button', { name: 'Add note' })).toBeDisabled();
  });
});
