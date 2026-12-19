export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Waits until something is true. If it never is, the error says what we were waiting for and,
 * through `describe`, what things looked like at the end, so a failure can be understood.
 */
export async function waitFor(
  condition: () => boolean,
  what: string,
  { timeoutMs = 3000, describe = () => '' }: { timeoutMs?: number; describe?: () => string } = {},
) {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) {
      const detail = describe();
      throw new Error(`Timed out waiting for: ${what}${detail ? `\n${detail}` : ''}`);
    }
    await sleep(10);
  }
}
