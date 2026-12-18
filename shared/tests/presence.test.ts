import { describe, expect, it } from 'vitest';
import { BOARD_HEIGHT, BOARD_WIDTH } from '../src/types';
import {
  NAME_MAX_LENGTH,
  PRESENCE_COLORS,
  cleanName,
  isPresenceColor,
  sanitizePresence,
} from '../src/presence';

describe('cleanName', () => {
  it('trims and squeezes spaces', () => {
    expect(cleanName('  Ada   Lovelace \n')).toBe('Ada Lovelace');
  });

  it('removes characters that cannot be seen', () => {
    expect(cleanName('A\u200Bd\u202Ea\u0007')).toBe('Ada');
    expect(cleanName('\u200B\u200B')).toBe('');
  });

  it('cuts long names without splitting an emoji', () => {
    const cut = cleanName('😀'.repeat(NAME_MAX_LENGTH + 10));
    expect(Array.from(cut)).toHaveLength(NAME_MAX_LENGTH);
    expect(cut).toBe('😀'.repeat(NAME_MAX_LENGTH));
  });

  it('keeps names in any language', () => {
    expect(cleanName('நிகேஷ்')).toBe('நிகேஷ்');
  });
});

describe('isPresenceColor', () => {
  it('accepts only colors from the list', () => {
    expect(isPresenceColor(PRESENCE_COLORS[2])).toBe(true);
    expect(isPresenceColor('red; background: url(x)')).toBe(false);
    expect(isPresenceColor('#000000')).toBe(false);
    expect(isPresenceColor(42)).toBe(false);
  });
});

describe('sanitizePresence', () => {
  const good = { name: 'Ada', color: PRESENCE_COLORS[4], cursor: { x: 10, y: 20 } };

  it('passes a good state through', () => {
    expect(sanitizePresence(good)).toEqual(good);
  });

  it('rejects things that are not a state, or have no usable name', () => {
    for (const bad of [null, undefined, 'hi', 7, [], {}, { name: 5 }, { ...good, name: '   ' }]) {
      expect(sanitizePresence(bad)).toBeNull();
    }
  });

  it('replaces an unknown color with a safe one', () => {
    expect(sanitizePresence({ ...good, color: 'url(javascript:1)' })?.color).toBe(
      PRESENCE_COLORS[0],
    );
  });

  it('keeps the cursor inside the board', () => {
    expect(sanitizePresence({ ...good, cursor: { x: 99999, y: -50 } })?.cursor).toEqual({
      x: BOARD_WIDTH,
      y: 0,
    });
    expect(sanitizePresence({ ...good, cursor: { x: 0, y: 99999 } })?.cursor).toEqual({
      x: 0,
      y: BOARD_HEIGHT,
    });
  });

  it('drops a cursor that is not two real numbers', () => {
    for (const cursor of [
      null,
      'x',
      { x: 1 },
      { x: '1', y: 2 },
      { x: NaN, y: 1 },
      { x: 1, y: Infinity },
    ]) {
      expect(sanitizePresence({ ...good, cursor })?.cursor).toBeNull();
    }
  });

  it('cleans the name', () => {
    expect(sanitizePresence({ ...good, name: '  Ada\u200B  ' })?.name).toBe('Ada');
  });
});
