/** How often a board is saved while people are working on it. */
export interface SaverTiming {
  /** Save this long after the last change... */
  delayMs: number;
  /** ...but never wait longer than this while changes keep coming. */
  maxWaitMs: number;
  /** After a failed save, try again after this long. */
  retryMs: number;
}

export const DEFAULT_SAVER_TIMING: SaverTiming = {
  delayMs: 2_000,
  maxWaitMs: 10_000,
  retryMs: 5_000,
};

/**
 * Saves a board without saving on every single change.
 *
 * Typing produces many changes a second, and each save is a trip to the database. So after a
 * change we wait a moment (`delayMs`) in case more are coming, but never longer than `maxWaitMs`,
 * so a board that is edited non-stop is still saved regularly. Only one save runs at a time.
 */
export class Saver {
  private dirty = false;
  private dirtySince = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private tail: Promise<void> = Promise.resolve(); // the saves, one after another
  private disposed = false;

  constructor(
    /** Saves the board as it is right now. */
    private readonly write: () => Promise<void>,
    private readonly onError: (error: unknown) => void,
    private readonly timing: SaverTiming = DEFAULT_SAVER_TIMING,
  ) {}

  /** Something changed: it will be saved soon. */
  markDirty() {
    if (this.disposed) return;
    if (!this.dirty) {
      this.dirty = true;
      this.dirtySince = Date.now();
    }
    const waited = Date.now() - this.dirtySince;
    this.schedule(Math.max(0, Math.min(this.timing.delayMs, this.timing.maxWaitMs - waited)));
  }

  /** Saves right now if anything is unsaved. Resolves when it is saved, rejects if saving failed. */
  flush(): Promise<void> {
    this.clearTimer();
    return this.enqueue();
  }

  /** Stops the timer. Nothing more is saved by itself. */
  dispose() {
    this.disposed = true;
    this.clearTimer();
  }

  private schedule(waitMs: number) {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.enqueue().catch((error: unknown) => {
        this.onError(error);
        if (!this.disposed) this.schedule(this.timing.retryMs); // the change is still unsaved: try again
      });
    }, waitMs);
    this.timer.unref(); // a waiting save never keeps the program alive
  }

  private clearTimer() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Queues one save behind any save that is already running. */
  private enqueue(): Promise<void> {
    const next = this.tail
      .catch(() => undefined) // an earlier save failing must not stop this one
      .then(async () => {
        if (!this.dirty) return; // an earlier save already covered it
        this.dirty = false;
        try {
          await this.write();
        } catch (error) {
          this.dirty = true; // still unsaved
          throw error;
        }
      });
    this.tail = next;
    return next;
  }
}
