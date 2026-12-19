import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  applyTheme,
  getChoice,
  isDark,
  nextChoice,
  parseChoice,
  setChoice,
  subscribeToTheme,
} from './theme';

/** A pretend "device setting" that tests can flip, and that tells listeners when it changes. */
function pretendDevice(startDark: boolean) {
  let dark = startDark;
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    })),
  );
  window.matchMedia = globalThis.matchMedia;
  return {
    switchTo(next: boolean) {
      dark = next;
      for (const l of listeners) l();
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
  document.documentElement.style.colorScheme = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('choices', () => {
  it('understands saved values, and treats anything else as system', () => {
    expect(parseChoice('light')).toBe('light');
    expect(parseChoice('dark')).toBe('dark');
    expect(parseChoice('system')).toBe('system');
    expect(parseChoice('purple')).toBe('system');
    expect(parseChoice(null)).toBe('system');
  });

  it('is dark when asked, or when auto and the device is dark', () => {
    expect(isDark('dark', false)).toBe(true);
    expect(isDark('light', true)).toBe(false);
    expect(isDark('system', true)).toBe(true);
    expect(isDark('system', false)).toBe(false);
  });

  it('goes Auto, Light, Dark, then back to Auto', () => {
    expect(nextChoice('system')).toBe('light');
    expect(nextChoice('light')).toBe('dark');
    expect(nextChoice('dark')).toBe('system');
  });
});

describe('saving and showing', () => {
  it('starts as system when nothing is saved', () => {
    expect(getChoice()).toBe('system');
  });

  it('saves a choice and puts the dark class on the page', () => {
    pretendDevice(false);

    setChoice('dark');

    expect(getChoice()).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('removes the dark class for light, even if the device is dark', () => {
    pretendDevice(true);
    setChoice('dark');

    setChoice('light');

    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('forgets the saved value for system, and follows the device', () => {
    pretendDevice(true);
    setChoice('light');

    setChoice('system');

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement).toHaveClass('dark');
  });

  it('still works when storage is blocked', () => {
    pretendDevice(false);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => setChoice('dark')).not.toThrow();
    expect(document.documentElement).toHaveClass('dark');
    vi.restoreAllMocks();
  });

  it('applyTheme works without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    window.matchMedia = undefined as never;

    expect(() => applyTheme('system')).not.toThrow();
    expect(document.documentElement).not.toHaveClass('dark');
  });
});

describe('subscribeToTheme', () => {
  it('tells the listener about a new choice, and stops after unsubscribing', () => {
    pretendDevice(false);
    const listener = vi.fn();
    const stop = subscribeToTheme(listener);

    setChoice('dark');
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    setChoice('light');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('follows the device while the choice is system', () => {
    const device = pretendDevice(false);
    const listener = vi.fn();
    const stop = subscribeToTheme(listener);

    device.switchTo(true);

    expect(document.documentElement).toHaveClass('dark');
    expect(listener).toHaveBeenCalled();
    stop();
  });

  it('ignores the device when a choice was made', () => {
    const device = pretendDevice(false);
    setChoice('light');
    const stop = subscribeToTheme(() => undefined);

    device.switchTo(true);

    expect(document.documentElement).not.toHaveClass('dark');
    stop();
  });

  it('follows a change made in another tab', () => {
    pretendDevice(false);
    const listener = vi.fn();
    const stop = subscribeToTheme(listener);

    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));

    expect(document.documentElement).toHaveClass('dark');
    expect(listener).toHaveBeenCalled();
    stop();
  });
});

describe('THEME_INIT_SCRIPT', () => {
  function run() {
    new Function(THEME_INIT_SCRIPT)();
  }

  it('turns dark on for a saved dark choice', () => {
    pretendDevice(false);
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    run();

    expect(document.documentElement).toHaveClass('dark');
  });

  it('follows a dark device when nothing is saved', () => {
    pretendDevice(true);

    run();

    expect(document.documentElement).toHaveClass('dark');
  });

  it('stays light for a saved light choice on a dark device', () => {
    pretendDevice(true);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');

    run();

    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('never throws, even when storage is blocked', () => {
    pretendDevice(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(run).not.toThrow();
    vi.restoreAllMocks();
  });
});
