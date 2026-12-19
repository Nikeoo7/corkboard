import { describe, expect, it } from 'vitest';
import { TokenBucket } from '../src/realtime/token-bucket';

describe('TokenBucket', () => {
  it('allows a burst up to its size, then says no', () => {
    const bucket = new TokenBucket(3, 1, 0);

    expect([bucket.take(0), bucket.take(0), bucket.take(0), bucket.take(0)]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it('refills over time', () => {
    const bucket = new TokenBucket(1, 2, 0); // two new tokens a second
    expect(bucket.take(0)).toBe(true);

    expect(bucket.take(100)).toBe(false); // 0.2 of a token so far
    expect(bucket.take(500)).toBe(true); // one whole token by now
  });

  it('never holds more than its size, however long it rests', () => {
    const bucket = new TokenBucket(2, 1, 0);

    const allowed = Array.from({ length: 5 }, () => bucket.take(1_000_000)).filter(Boolean);

    expect(allowed).toHaveLength(2);
  });
});
