import { createHash, randomBytes } from 'node:crypto';

/** A new unguessable key: 16 random bytes written in URL-safe characters (always 22 of them). */
export function generateKey(): string {
  return randomBytes(16).toString('base64url');
}

/**
 * A fingerprint of a key. The edit key is stored only as this fingerprint, so someone who can read
 * the database still cannot open an edit link (a fingerprint cannot be turned back into the key).
 * The key is random and long, so a plain fast hash is enough: there is nothing to guess.
 */
export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}
