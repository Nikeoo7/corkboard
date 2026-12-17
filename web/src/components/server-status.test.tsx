import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerStatus } from './server-status';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ServerStatus', () => {
  it('starts by saying it is checking', () => {
    fetchMock.mockReturnValue(new Promise(() => {})); // never answers
    render(<ServerStatus />);

    expect(screen.getByRole('status')).toHaveTextContent('Checking the server');
  });

  it('asks the health route and shows "online" when the server answers', async () => {
    fetchMock.mockResolvedValue({ ok: true });
    render(<ServerStatus />);

    expect(await screen.findByText('Server online')).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/health');
  });

  it('shows "offline" when the server answers with an error', async () => {
    fetchMock.mockResolvedValue({ ok: false });
    render(<ServerStatus />);

    expect(await screen.findByText(/Server offline/)).toBeInTheDocument();
  });

  it('shows "offline" when the server cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<ServerStatus />);

    expect(await screen.findByText(/Server offline/)).toBeInTheDocument();
  });
});
