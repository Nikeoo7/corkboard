import { BOARD_KEY_PATTERN } from '@corkboard/shared';
import { describe, expect, it } from 'vitest';
import { generateKey, hashKey } from '../src/boards/keys';

describe('generateKey', () => {
  it('makes keys that match the shared key shape', () => {
    for (let i = 0; i < 50; i++) expect(generateKey()).toMatch(BOARD_KEY_PATTERN);
  });

  it('never makes the same key twice', () => {
    const keys = new Set(Array.from({ length: 1000 }, generateKey));
    expect(keys.size).toBe(1000);
  });
});

describe('hashKey', () => {
  it('gives the same fingerprint for the same key', () => {
    expect(hashKey('abc')).toBe(hashKey('abc'));
  });

  it('gives different fingerprints for different keys, and never the key itself', () => {
    const key = generateKey();
    expect(hashKey(key)).not.toBe(hashKey(generateKey()));
    expect(hashKey(key)).not.toContain(key);
    expect(hashKey(key)).toMatch(/^[0-9a-f]{64}$/);
  });
});
