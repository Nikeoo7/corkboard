import { createNote, type Note } from '@corkboard/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadText } from '@/lib/download';
import { ExportMenu } from './export-menu';

vi.mock('@/lib/download', () => ({ downloadText: vi.fn() }));
const download = vi.mocked(downloadText);

const notes: Note[] = [{ ...createNote(0, 'n1'), x: 10, y: 10, text: 'hello', color: 'pink' }];

beforeEach(() => {
  download.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T10:30:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ExportMenu', () => {
  it('is closed until you press Export', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    render(<ExportMenu notes={notes} />);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Export' }));

    expect(screen.getByRole('region', { name: 'Export this board' })).toBeInTheDocument();
  });

  it('downloads Markdown', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    render(<ExportMenu notes={notes} />);
    await user.click(screen.getByRole('button', { name: 'Export' }));

    await user.click(screen.getByRole('button', { name: 'Download Markdown' }));

    expect(download).toHaveBeenCalledTimes(1);
    const [name, type, content] = download.mock.calls[0];
    expect(name).toBe('corkboard-2026-12-19.md');
    expect(type).toBe('text/markdown');
    expect(content).toContain('- [Pink] hello');
  });

  it('downloads JSON', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    render(<ExportMenu notes={notes} />);
    await user.click(screen.getByRole('button', { name: 'Export' }));

    await user.click(screen.getByRole('button', { name: 'Download JSON' }));

    const [name, type, content] = download.mock.calls[0];
    expect(name).toBe('corkboard-2026-12-19.json');
    expect(type).toBe('application/json');
    expect(JSON.parse(content).notes[0]).toMatchObject({ text: 'hello', color: 'pink' });
  });

  it('closes after a download and returns the focus to the button', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    render(<ExportMenu notes={notes} />);
    await user.click(screen.getByRole('button', { name: 'Export' }));

    await user.click(screen.getByRole('button', { name: 'Download JSON' }));

    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toHaveFocus();
  });

  it('closes with Escape and returns the focus to the button', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    render(<ExportMenu notes={notes} />);
    await user.click(screen.getByRole('button', { name: 'Export' }));

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toHaveFocus();
  });

  it('closes when you click somewhere else', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    render(
      <>
        <p>elsewhere</p>
        <ExportMenu notes={notes} />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Export' }));

    await user.click(screen.getByText('elsewhere'));

    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('exports the notes it is given, even when there are none', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined });
    render(<ExportMenu notes={[]} />);
    await user.click(screen.getByRole('button', { name: 'Export' }));

    await user.click(screen.getByRole('button', { name: 'Download Markdown' }));

    expect(download.mock.calls[0][2]).toContain('The board is empty.');
  });
});
