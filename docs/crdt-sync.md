# How Corkboard syncs with Yjs

Step 3 relayed actions between browsers and hit four limits (see [websocket-limits.md](websocket-limits.md); the code as it was is tagged `step-3-plain-websockets`). Step 4 replaces the sync with [Yjs](https://github.com/yjs/yjs), a CRDT library.

## The idea in one paragraph

Instead of sending "do this action" and hoping everyone applies actions in the same order, every browser keeps a full copy of the board (a `Y.Doc`). A change to the copy produces a small **update**. Updates can be applied in **any order, any number of times**, and every copy ends up identical. That one property removes the ordering problem, and it also makes offline work and server restarts safe.

## How a board is stored

```
Y.Doc
 └─ "notes": Y.Map   note id → note
                       ├─ x, y      numbers
                       ├─ z         number: higher is drawn on top
                       ├─ color     one of the five colors
                       └─ text      Y.Text
```

`Y.Text` is what makes two people typing in one note work: an insert says "after this character", not "at position 5", so it still means the same thing after someone else's edit has moved the text around. The textarea itself only knows the whole string, so `editNoteText` compares old and new text and sends just the small insert and delete (`shared/src/text-edit.ts`).

All the operations live in `shared/src/board-doc.ts` and are used by both the web app and the tests.

## How it reaches other people

```mermaid
sequenceDiagram
  participant A as Alice's browser (Y.Doc)
  participant S as Server (Y.Doc per board)
  participant B as Bob's browser (Y.Doc)
  A->>S: connect: "this is what I have" (sync step 1)
  S-->>A: "here is what you are missing" (sync step 2)
  S->>A: "this is what I have"
  A-->>S: everything the server is missing
  Note over A,S: Alice edits a note
  A->>S: update (a few bytes)
  S->>B: update
  Note over B: merged into Bob's copy
```

The browser uses the standard [`y-websocket`](https://github.com/yjs/y-websocket) client, which handles reconnecting. The server (`server/src/realtime/`) speaks the same protocol with [`y-protocols`](https://github.com/yjs/y-protocols), on the `ws` library. It does not decide who wins, because it does not need to.

## The four limits, one by one

| Limit in Step 3                                     | What happens now                                                                                    | Where it is tested                                            |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Two people edit one note: screens disagree for good | Both screens end up identical, and both people's words are kept                                     | `shared/tests/board-doc.test.ts`, `server/tests/sync.test.ts` |
| Offline work is thrown away on reconnect            | Work done offline is merged with everyone else's on reconnect                                       | same files                                                    |
| The server forgets a board when everyone leaves     | A browser still holds a full copy and hands it back to a restarted server. Saved properly in Step 6 | `server/tests/sync.test.ts` ("bring the board back...")       |
| Every drag step and keystroke sends a lot           | Updates are a few bytes each                                                                        | n/a                                                           |

## Undo

Undo is per person. `Y.UndoManager` only tracks changes made in your own browser, so pressing Ctrl/Cmd+Z never removes something another person did. Typing and dragging are grouped, so one undo steps back over a whole word or drag.

## Cursors in the middle of someone else's edit

When another person edits the note you are typing in, the browser normally throws your cursor to the end. `NoteTextarea` works out what the other person changed and moves your cursor by the same amount, so it stays on the same letter.

## What the server does not do (yet)

Be clear about the trust model: the server merges whatever a connected browser sends. It cannot reject a bad change after the fact, because that is how CRDTs work. What it does today:

- refuses connections from other websites (origin check) and bad board keys
- limits one message to 1 MB and closes connections that send broken messages
- never trusts what it reads: the web app replaces missing or wrong values with safe ones (`readNotes`, and `sanitizePresence` for names, colors and pointers)

What it does not do yet: limit how much a single connection can send over time, or cap the size of a board. Share links and view-only access (Step 6) are where this gets enforced.
