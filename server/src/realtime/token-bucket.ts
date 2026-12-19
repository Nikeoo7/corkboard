/**
 * A limit on how fast something may happen, that still allows a short burst.
 *
 * Picture a bucket of tokens that refills at a steady pace. Each message costs one token. A burst
 * of messages is fine while the bucket has tokens, but a connection that keeps sending faster than
 * the refill pace runs dry, and `take()` starts answering false.
 */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
    now = Date.now(),
  ) {
    this.tokens = capacity;
    this.last = now;
  }

  /** Spends one token. Returns false when there are none left. */
  take(now = Date.now()): boolean {
    const refilled = this.tokens + ((now - this.last) / 1000) * this.refillPerSecond;
    this.tokens = Math.min(this.capacity, refilled);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
