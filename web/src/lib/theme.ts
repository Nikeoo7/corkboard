/**
 * Light, dark, or "system" (follow the device). The choice is saved in this browser only.
 * The page gets a "dark" class on its <html> element; Tailwind's dark: styles key off that class.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'corkboard:theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function parseChoice(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function isDark(choice: ThemeChoice, systemPrefersDark: boolean): boolean {
  return choice === 'dark' || (choice === 'system' && systemPrefersDark);
}

/** The order the toggle button goes through. */
export function nextChoice(choice: ThemeChoice): ThemeChoice {
  return choice === 'system' ? 'light' : choice === 'light' ? 'dark' : 'system';
}

export const CHOICE_LABEL: Record<ThemeChoice, string> = {
  system: 'Auto',
  light: 'Light',
  dark: 'Dark',
};

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;
}

/** The saved choice. "system" when nothing is saved, or when storage is blocked. */
export function getChoice(): ThemeChoice {
  try {
    return parseChoice(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

/** Puts the choice on the page: the "dark" class and the browser's own color scheme (scrollbars, forms). */
export function applyTheme(choice: ThemeChoice) {
  const dark = isDark(choice, systemPrefersDark());
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
}

const listeners = new Set<() => void>();

/** Saves a choice, shows it, and tells everything that is watching. */
export function setChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage is blocked: the choice still applies until the page is closed.
  }
  applyTheme(choice);
  for (const listener of listeners) listener();
}

/**
 * For useSyncExternalStore. Also follows the device when it switches between light and dark
 * (while the choice is "system"), and other tabs changing the choice.
 */
export function subscribeToTheme(listener: () => void) {
  listeners.add(listener);
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;
  const refresh = () => {
    applyTheme(getChoice());
    listener();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) refresh();
  };
  media?.addEventListener('change', refresh);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener('change', refresh);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Runs in the page's <head> before anything is drawn, so a dark page never flashes white first.
 * It repeats the logic of getChoice + applyTheme in plain JavaScript, because React is not running yet.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});var d=c==='dark'||(c!=='light'&&window.matchMedia('${DARK_QUERY}').matches);var r=document.documentElement;if(d)r.classList.add('dark');r.style.colorScheme=d?'dark':'light';}catch(e){}})();`;
