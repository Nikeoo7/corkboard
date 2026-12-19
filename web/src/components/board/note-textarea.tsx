'use client';

import { NOTE_MAX_LENGTH, diffText, transformIndex } from '@corkboard/shared';
import { useEffect, useLayoutEffect, useRef, type ChangeEvent, type SyntheticEvent } from 'react';

interface NoteTextareaProps {
  value: string;
  onChange: (text: string) => void;
  readOnly?: boolean;
  /** Put the cursor in the box when it appears (a note you just added). */
  focusOnMount?: boolean;
  /** Escape was pressed inside the box. */
  onEscape?: () => void;
}

/**
 * A text box that can be changed by someone else while you are typing in it.
 *
 * Normally, when the text changes from outside, the browser throws your cursor to the end.
 * Here, when somebody else edits the note, we work out what they changed and move your cursor
 * by the same amount, so it stays on the same letter.
 */
export function NoteTextarea({
  value,
  onChange,
  readOnly = false,
  focusOnMount = false,
  onEscape,
}: NoteTextareaProps) {
  const element = useRef<HTMLTextAreaElement>(null);
  const selection = useRef({ start: 0, end: 0 }); // where this person's cursor is
  const shown = useRef(value); // what the box showed last time
  const typed = useRef(value); // the last thing this person typed

  useEffect(() => {
    if (focusOnMount) element.current?.focus();
  }, [focusOnMount]);

  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = value;
    const box = element.current;
    // Nothing changed, or the change is just this person typing: nothing to fix.
    if (!box || value === before || value === typed.current) return;
    if (document.activeElement !== box) return;

    const edit = diffText(before, value);
    const start = transformIndex(selection.current.start, edit);
    const end = transformIndex(selection.current.end, edit);
    box.setSelectionRange(start, end);
    selection.current = { start, end };
  }, [value]);

  function rememberSelection(event: SyntheticEvent<HTMLTextAreaElement>) {
    const { selectionStart, selectionEnd } = event.currentTarget;
    selection.current = { start: selectionStart, end: selectionEnd };
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    typed.current = event.target.value;
    rememberSelection(event);
    onChange(event.target.value);
  }

  return (
    <textarea
      ref={element}
      aria-label="Note text"
      value={value}
      maxLength={NOTE_MAX_LENGTH}
      readOnly={readOnly}
      placeholder={readOnly ? '' : 'Write something...'}
      onChange={handleChange}
      onSelect={rememberSelection}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onEscape?.();
      }}
      className="min-h-0 flex-1 resize-none bg-transparent p-2 text-base outline-none placeholder:text-zinc-600"
    />
  );
}
