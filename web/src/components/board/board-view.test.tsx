import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { lastProvider, resetProviders } from '@/test/fake-provider';
import { useBoardDoc } from '@/lib/board/use-board-doc';
import { BoardView } from './board-view';

/** The board with a real Yjs document and a pretend connection, so these tests need no server. */
function Board() {
  const board = useBoardDoc('test');
  return <BoardView {...board} />;
}

beforeEach(() => {
  resetProviders();
});

const provider = () => lastProvider();
const receiveBoard = () => act(() => provider().emit('sync', true));

async function addNote(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Add note' }));
}

describe('BoardView', () => {
  it('says it is loading, then that the board is empty', () => {
    render(<Board />);
    expect(screen.getByText('Loading the board...')).toBeInTheDocument();

    receiveBoard();

    expect(screen.getByText(/The board is empty/)).toBeInTheDocument();
    expect(screen.getByText('0 notes')).toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  it('adds notes and counts them', async () => {
    const user = userEvent.setup();
    render(<Board />);
    receiveBoard();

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

  it('undoes and redoes with the buttons', async () => {
    const user = userEvent.setup();
    render(<Board />);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled();

    await addNote(user);
    expect(screen.getAllByRole('article')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('shows whether the board is live', () => {
    render(<Board />);
    expect(screen.getByRole('status')).toHaveTextContent('Connecting');

    act(() => provider().emit('status', { status: 'connected' }));
    expect(screen.getByRole('status')).toHaveTextContent('Live');

    act(() => provider().emit('status', { status: 'disconnected' }));
    expect(screen.getByRole('status')).toHaveTextContent('Offline');
  });
});
