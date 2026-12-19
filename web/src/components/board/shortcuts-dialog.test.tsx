import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ShortcutsDialog } from './shortcuts-dialog';

describe('ShortcutsDialog', () => {
  it('is a labelled modal dialog listing the shortcuts', () => {
    render(<ShortcutsDialog onClose={() => undefined} readOnly={false} />);

    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Add a note')).toBeInTheDocument();
    expect(within(dialog).getByText('N')).toBeInTheDocument();
  });

  it('closes with the button, with Escape, and when the dark area behind it is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ShortcutsDialog onClose={onClose} readOnly={false} />);

    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('dialog').parentElement as HTMLElement);

    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('does not close when its own text is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ShortcutsDialog onClose={onClose} readOnly={false} />);

    await user.click(screen.getByRole('heading', { name: 'Keyboard shortcuts' }));

    expect(onClose).not.toHaveBeenCalled();
  });
});
