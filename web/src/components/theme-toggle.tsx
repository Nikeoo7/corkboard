'use client';

import { useSyncExternalStore } from 'react';
import {
  CHOICE_LABEL,
  getChoice,
  nextChoice,
  setChoice,
  subscribeToTheme,
  type ThemeChoice,
} from '@/lib/theme';

const serverChoice = (): ThemeChoice => 'system';

/** One button that goes Auto → Light → Dark → Auto. Auto follows the device. */
export function ThemeToggle() {
  const choice = useSyncExternalStore(subscribeToTheme, getChoice, serverChoice);
  const next = nextChoice(choice);

  return (
    <button
      type="button"
      onClick={() => setChoice(next)}
      aria-label={`Theme: ${CHOICE_LABEL[choice]}. Switch to ${CHOICE_LABEL[next]}.`}
      className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
    >
      Theme: {CHOICE_LABEL[choice]}
    </button>
  );
}
