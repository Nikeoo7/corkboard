import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from '@/lib/theme';
import { ThemeToggle } from './theme-toggle';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
});

describe('ThemeToggle', () => {
  it('starts on Auto and says what pressing it does', () => {
    render(<ThemeToggle />);

    expect(screen.getByRole('button', { name: 'Theme: Auto. Switch to Light.' })).toHaveTextContent(
      'Theme: Auto',
    );
  });

  it('goes through Light and Dark and back to Auto', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('button', { name: /Theme: Light/ })).toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('dark');

    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('button', { name: /Theme: Dark/ })).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('button', { name: /Theme: Auto/ })).toBeInTheDocument();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('shows a choice that was saved earlier', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    render(<ThemeToggle />);

    expect(screen.getByRole('button', { name: /Theme: Dark/ })).toBeInTheDocument();
  });
});
