import '@testing-library/jest-dom/vitest'; // adds matchers like toBeDisabled() and toHaveAttribute()
import { cleanup } from '@testing-library/react';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { afterEach, vi } from 'vitest';

// Remove rendered components between tests so they cannot affect each other.
afterEach(() => cleanup());

// next/link needs Next.js's router. In tests a plain <a> is all we need.
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) =>
    createElement('a', { href, ...rest }, children),
}));
