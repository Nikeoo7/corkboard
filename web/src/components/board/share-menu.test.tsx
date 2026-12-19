import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ShareMenu } from './share-menu';

const EDIT = 'E'.repeat(22);
const VIEW = 'V'.repeat(22);

describe('ShareMenu', () => {
  it('is closed until you press Share', async () => {
    const user = userEvent.setup();
    render(<ShareMenu editKey={EDIT} viewKey={VIEW} />);
    expect(screen.queryByRole('region', { name: 'Share this board' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Share' }));

    expect(screen.getByRole('region', { name: 'Share this board' })).toBeInTheDocument();
  });

  it('shows the edit link and the view-only link', async () => {
    const user = userEvent.setup();
    render(<ShareMenu editKey={EDIT} viewKey={VIEW} />);

    await user.click(screen.getByRole('button', { name: 'Share' }));

    expect(screen.getByLabelText('Edit link')).toHaveValue(`${window.location.origin}/b/${EDIT}`);
    expect(screen.getByLabelText('View-only link')).toHaveValue(
      `${window.location.origin}/b/${VIEW}`,
    );
  });

  it('warns that links are secrets', async () => {
    const user = userEvent.setup();
    render(<ShareMenu editKey={EDIT} viewKey={VIEW} />);

    await user.click(screen.getByRole('button', { name: 'Share' }));

    expect(
      within(screen.getByRole('region', { name: 'Share this board' })).getByText(
        /Anyone with a link/,
      ),
    ).toBeInTheDocument();
  });

  it('copies a link and says so', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<ShareMenu editKey={EDIT} viewKey={VIEW} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));

    await user.click(screen.getByRole('button', { name: 'Copy view-only link' }));

    expect(write).toHaveBeenCalledWith(`${window.location.origin}/b/${VIEW}`);
    expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();
  });
});
