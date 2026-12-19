import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Saver } from '../src/realtime/saver';

const TIMING = { delayMs: 1000, maxWaitMs: 4000, retryMs: 500 };

let writes: number;
let failures: number;
let errors: unknown[];
let saver: Saver;

beforeEach(() => {
  vi.useFakeTimers();
  writes = 0;
  failures = 0;
  errors = [];
  saver = new Saver(
    async () => {
      if (failures > 0) {
        failures--;
        throw new Error('db down');
      }
      writes++;
    },
    (error) => errors.push(error),
    TIMING,
  );
});

afterEach(() => {
  saver.dispose();
  vi.useRealTimers();
});

describe('Saver', () => {
  it('saves a moment after a change', async () => {
    saver.markDirty();
    expect(writes).toBe(0);

    await vi.advanceTimersByTimeAsync(1000);

    expect(writes).toBe(1);
  });

  it('turns many quick changes into one save', async () => {
    for (let i = 0; i < 10; i++) {
      saver.markDirty();
      await vi.advanceTimersByTimeAsync(300);
    }
    await vi.advanceTimersByTimeAsync(1000);

    expect(writes).toBeGreaterThanOrEqual(1);
    expect(writes).toBeLessThanOrEqual(2);
  });

  it('still saves while changes never stop (the max wait)', async () => {
    for (let i = 0; i < 20; i++) {
      saver.markDirty();
      await vi.advanceTimersByTimeAsync(500); // 10 s of non-stop changes
    }

    expect(writes).toBeGreaterThanOrEqual(2);
  });

  it('flush saves at once, and does nothing when nothing changed', async () => {
    saver.markDirty();
    await saver.flush();
    expect(writes).toBe(1);

    await saver.flush();
    expect(writes).toBe(1);
  });

  it('tries again after a failure, and reports it', async () => {
    failures = 2;
    saver.markDirty();

    await vi.advanceTimersByTimeAsync(1000); // first try fails
    expect(writes).toBe(0);
    await vi.advanceTimersByTimeAsync(500); // second fails
    await vi.advanceTimersByTimeAsync(500); // third works

    expect(errors).toHaveLength(2);
    expect(writes).toBe(1);
  });

  it('lets flush fail, and keeps the change for the next try', async () => {
    failures = 1;
    saver.markDirty();

    await expect(saver.flush()).rejects.toThrow('db down');
    await saver.flush();

    expect(writes).toBe(1);
  });

  it('never runs two saves at the same time', async () => {
    vi.useRealTimers();
    let running = 0;
    let most = 0;
    const slow = new Saver(
      async () => {
        running++;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 20));
        running--;
      },
      () => undefined,
      TIMING,
    );

    slow.markDirty();
    const first = slow.flush();
    slow.markDirty();
    const second = slow.flush();
    await Promise.all([first, second]);

    expect(most).toBe(1);
    slow.dispose();
  });

  it('stops saving by itself after dispose', async () => {
    saver.markDirty();
    saver.dispose();

    await vi.advanceTimersByTimeAsync(10_000);

    expect(writes).toBe(0);
  });
});
