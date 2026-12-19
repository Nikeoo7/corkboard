import { PRESENCE_COLORS, addNote as addNoteToDoc, createNote, readNotes } from '@corkboard/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastProvider, remotePerson, resetProviders } from '@/test/fake-provider';
import { useBoardDoc } from '@/lib/board/use-board-doc';
import { usePresence } from '@/lib/board/use-presence';
import { BoardView } from './board-view';

const TEST_KEY = 'A'.repeat(22);

/** The board with a real Yjs document and a pretend connection, so these tests need no server. */
function Board() {
  const { awareness, ...board } = useBoardDoc(TEST_KEY);
  const presence = usePresence(awareness);
  return <BoardView {...board} presence={presence} />;
}

/** A view-only visitor: the same board, opened with a view link. */
function ViewerBoard() {
  const { awareness, ...board } = useBoardDoc(TEST_KEY, { readOnly: true });
  const presence = usePresence(awareness);
  return <BoardView {...board} presence={presence} readOnly />;
}

beforeEach(() => {
  resetProviders();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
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

describe('BoardView: who is here', () => {
  const adaState = { name: 'Ada', color: PRESENCE_COLORS[4], cursor: { x: 120, y: 80 } };

  it('shows you with a guest name, which you can change', async () => {
    const user = userEvent.setup();
    render(<Board />);
    expect(screen.getByRole('img', { name: /^Guest \d{4} \(you\)$/ })).toBeInTheDocument();

    const name = screen.getByRole('textbox', { name: 'Your name' });
    await user.clear(name);
    await user.type(name, 'Grace');
    await user.tab(); // leaving the box saves the name

    expect(screen.getByRole('img', { name: 'Grace (you)' })).toBeInTheDocument();
    expect(provider().awareness.getLocalState()?.name).toBe('Grace');
  });

  it('keeps your old name if you press Escape', async () => {
    const user = userEvent.setup();
    render(<Board />);
    const name = screen.getByRole('textbox', { name: 'Your name' });
    const before = (name as HTMLInputElement).value;

    await user.type(name, 'xyz');
    await user.keyboard('{Escape}');
    await user.tab();

    expect(name).toHaveValue(before);
  });

  it('shows other people, and where their mouse pointers are', () => {
    render(<Board />);
    const ada = remotePerson(provider().awareness);

    act(() => ada.show(adaState));

    expect(screen.getByRole('img', { name: 'Ada' })).toBeInTheDocument();
    const pointer = screen.getByTestId('remote-cursor');
    expect(pointer).toHaveTextContent('Ada');
    expect(pointer).toHaveStyle({ transform: 'translate(120px, 80px)' });
  });

  it('shows a person without a pointer when their mouse is off the board', () => {
    render(<Board />);
    const ada = remotePerson(provider().awareness);

    act(() => ada.show({ ...adaState, cursor: null }));

    expect(screen.getByRole('img', { name: 'Ada' })).toBeInTheDocument();
    expect(screen.queryByTestId('remote-cursor')).not.toBeInTheDocument();
  });

  it('removes a person and their pointer when they leave', () => {
    render(<Board />);
    const ada = remotePerson(provider().awareness);
    act(() => ada.show(adaState));

    act(() => ada.leave());

    expect(screen.queryByRole('img', { name: 'Ada' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('remote-cursor')).not.toBeInTheDocument();
  });

  it('sums up a crowd instead of filling the toolbar', () => {
    render(<Board />);
    act(() => {
      for (let i = 1; i <= 8; i++)
        remotePerson(provider().awareness).show({ ...adaState, name: `P${i}` });
    });

    const list = screen.getByRole('list', { name: 'People on this board' });
    expect(within(list).getAllByRole('img')).toHaveLength(7); // you and six others
    expect(within(list).getByLabelText('2 more')).toBeInTheDocument();
  });

  it('tells the others where your mouse is on the board, and when it leaves', () => {
    vi.useFakeTimers();
    render(<Board />);
    const board = screen.getByTestId('board-surface');

    fireEvent.pointerMove(board, { clientX: 30, clientY: 40 });
    expect(provider().awareness.getLocalState()?.cursor).toEqual({ x: 30, y: 40 });

    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.pointerLeave(board);
    expect(provider().awareness.getLocalState()?.cursor).toBeNull();
  });

  it('draws pointers above the notes and lets clicks go through them', () => {
    render(<Board />);
    act(() => remotePerson(provider().awareness).show(adaState));

    const layer = screen.getByTestId('remote-cursor').parentElement;
    expect(layer).toHaveClass('pointer-events-none');
    expect(layer).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('BoardView: view-only', () => {
  /** Puts a note on the board the way another person's change would arrive. */
  function remoteNote(text = 'hello') {
    act(() => {
      const doc = lastProvider().doc;
      addNoteToDoc(doc, { ...createNote(0, 'n1'), text });
    });
  }

  it('shows the notes but no editing tools', () => {
    render(<ViewerBoard />);
    receiveBoard();
    remoteNote();

    expect(screen.getByText('View only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add note' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Note text' })).toHaveValue('hello');
  });

  it('does not let you type, recolor or delete', async () => {
    const user = userEvent.setup();
    render(<ViewerBoard />);
    receiveBoard();
    remoteNote();

    await user.type(screen.getByRole('textbox', { name: 'Note text' }), 'more');

    expect(screen.getByRole('textbox', { name: 'Note text' })).toHaveValue('hello');
    expect(screen.getByRole('textbox', { name: 'Note text' })).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Delete note' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Pink' })).toBeDisabled();
  });

  it('does not move a note when you drag it', () => {
    render(<ViewerBoard />);
    receiveBoard();
    remoteNote();
    const handle = screen.getByTestId('note-handle');
    const { x, y } = readNotes(lastProvider().doc)[0];

    fireEvent.pointerDown(handle, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, { clientX: 200, clientY: 200 });

    expect(readNotes(lastProvider().doc)[0]).toMatchObject({ x, y });
  });

  it('ignores Ctrl+Z', () => {
    render(<ViewerBoard />);
    receiveBoard();
    remoteNote();

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });

    expect(readNotes(lastProvider().doc)).toHaveLength(1);
  });

  it('still shows who is here', () => {
    render(<ViewerBoard />);

    expect(screen.getByRole('list', { name: 'People on this board' })).toBeInTheDocument();
  });
});
