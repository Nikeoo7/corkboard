# Keyboard, accessibility, export and dark mode

This is Step 7. None of it changes how boards sync. It makes the board usable without a mouse, readable for screen reader users, easy to take away, and comfortable in the dark.

## Keyboard

| Keys                           | What happens                              |
| ------------------------------ | ----------------------------------------- |
| `N`                            | Add a note, and put the cursor in it      |
| `?`                            | Show the list of shortcuts                |
| `Ctrl/Cmd + Z`                 | Undo (`Shift + Z` or `Y` redoes)          |
| `Tab`                          | Move between the buttons and the notes    |
| `Enter` (on a note)            | Go to the note's text                     |
| `Esc` (in a note's text)       | Go back to the note                       |
| Arrow keys (on a note)         | Move it 10 pixels (hold `Shift` for 50)   |
| `Delete` or `Backspace` (note) | Delete it, and put the focus on the board |

Two rules keep this safe:

1. **Single-letter keys never fire while you type.** `useShortcuts` (`web/src/lib/board/use-shortcuts.ts`) checks whether the key press is going into a text box. If it is, it does nothing. It also ignores `Ctrl`, `Cmd` and `Alt`, which belong to the browser.
2. **Keys on a note only work when the note itself has the focus.** The note checks `event.target === event.currentTarget`. Arrow keys typed inside its text box move the text cursor, not the note.

A viewer (view-only link) can still press `?` and Tab around, but nothing that edits does anything. The shortcuts list hides the editing keys for them.

## Accessibility

| What                         | How                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Reach everything by keyboard | Notes are focusable (`tabIndex=0`); colors and delete are real buttons                                           |
| See where you are            | One focus ring for the whole app (`:focus-visible` in `globals.css`), a lighter one in dark mode                 |
| Skip the toolbar             | A "Skip to the board" link, the first thing Tab reaches                                                          |
| Know what a note is          | Each note is an `article` named by its color ("Pink note")                                                       |
| Hear what changes            | `LiveAnnouncer`: "Ada joined", "Note added. 3 notes." (screen readers only)                                      |
| Not hear too much            | It stays quiet until the board has loaded, and ignores renames and mouse moves                                   |
| Dialogs                      | The shortcuts list is a modal dialog: focus goes in, `Tab` stays in, `Esc` closes, focus returns to where it was |
| Pop-ups close                | Share and Export close with `Esc` (focus returns to their button) or a click elsewhere                           |
| Less motion                  | Animations and transitions are switched off for people who ask their device for that                             |
| Bigger targets               | The color buttons on notes are 20 pixels, up from 16                                                             |
| Pointers are decoration      | Other people's mouse pointers are hidden from screen readers (they would only be noise)                          |

How the announcer decides what to say: it keeps the last list of people and note count, and compares it with the new one while drawing (`describeChanges` in `web/src/lib/board/announce.ts`). The comparison is a plain function with its own tests.

What is **not** covered: dragging a note with the mouse has a keyboard equivalent (arrows), but there is no screen reader instruction on a note itself, only the shortcuts list. A real audit with a screen reader (VoiceOver, NVDA) is still worth doing.

## Export

The Export button offers two files, made in your browser (nothing is sent to the server):

- **Markdown**: a list in reading order, with each note's color: `- [Pink] buy milk`. Special characters in the text are escaped so they cannot turn into formatting.
- **JSON**: `{ app, version, exportedAt, notes: [{ text, color, x, y }] }`. Note ids are left out because they mean nothing outside the board. The `version` field is there so a future import can read old files.

Both run on the notes you see right now, so a viewer can export too. The functions are pure (`shared/src/export.ts`): the time is passed in instead of read inside, so the same notes always give the same file, which makes them easy to test.

Reading order: top to bottom in rows 60 pixels tall, left to right inside a row, with the id as the last tie-breaker so the order never changes between runs.

Not included: a picture (PNG) export, and import.

## Dark mode

The button cycles **Auto → Light → Dark**. Auto follows the device and changes with it.

How it works:

1. Tailwind's `dark:` styles are tied to a `dark` class on the `<html>` element (`@custom-variant` in `globals.css`), not to the device setting directly.
2. A tiny script in `<head>` (`THEME_INIT_SCRIPT`) sets that class **before the page is drawn**, so a dark page never flashes white.
3. The choice is saved in `localStorage` (nothing is saved for Auto). If storage is blocked, the choice still works until the page closes.
4. `ThemeToggle` reads the choice with `useSyncExternalStore`, so every toggle on the page, and other tabs, stay in step.

## Where the code is

| File                                            | What it does                                  |
| ----------------------------------------------- | --------------------------------------------- |
| `web/src/lib/theme.ts`                          | Choices, saving, the class, the head script   |
| `web/src/components/theme-toggle.tsx`           | The theme button                              |
| `web/src/lib/board/use-shortcuts.ts`            | `N` and `?`                                   |
| `web/src/components/board/shortcuts-dialog.tsx` | The shortcuts list                            |
| `web/src/components/board/note-card.tsx`        | Keys on a focused note                        |
| `web/src/components/board/live-announcer.tsx`   | Spoken updates                                |
| `web/src/lib/board/announce.ts`                 | What to say                                   |
| `web/src/lib/use-dismiss.ts`                    | Close a pop-up with `Esc` or an outside click |
| `shared/src/export.ts`                          | Markdown and JSON                             |
| `web/src/components/board/export-menu.tsx`      | The Export button                             |
| `web/src/lib/download.ts`                       | Saves text as a file                          |
