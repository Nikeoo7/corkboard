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

// y-websocket would open a real network connection. Tests get a pretend provider instead, which
// can be told to "receive" events: WebsocketProvider.instances[0].emit('status', {...}).
vi.mock('y-websocket', () => {
  class WebsocketProvider {
    static instances: WebsocketProvider[] = [];
    destroyed = false;
    /** The "who is here" object the app passed in. Tests use it to play other people. */
    readonly awareness: unknown;
    private listeners = new Map<string, Set<(arg: unknown) => void>>();

    constructor(
      readonly url: string,
      readonly room: string,
      readonly doc: unknown,
      options?: { awareness?: unknown },
    ) {
      this.awareness = options?.awareness;
      WebsocketProvider.instances.push(this);
    }

    on(event: string, listener: (arg: unknown) => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(listener);
    }

    off(event: string, listener: (arg: unknown) => void) {
      this.listeners.get(event)?.delete(listener);
    }

    emit(event: string, arg: unknown) {
      for (const listener of this.listeners.get(event) ?? []) listener(arg);
    }

    destroy() {
      this.destroyed = true;
    }
  }
  return { WebsocketProvider };
});
