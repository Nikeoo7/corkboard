# Where plain WebSockets break

> This describes Step 3. The code as it was then is tagged `step-3-plain-websockets`. Step 4 replaced it with Yjs: see [crdt-sync.md](crdt-sync.md).

Step 3 of Corkboard syncs the board the simplest way that works:

1. Every change is a small **action** (`add`, `move`, `edit`, ...).
2. Your screen applies your own action **at once**, and sends it to the server.
3. The server applies it to its own copy of the board, in the order messages arrive, and **relays it** to everyone else in the room.
4. Everyone else applies it with the same reducer.
5. Someone who joins late gets the server's whole board (a _snapshot_) first.

For one person, or for people who never touch the same thing at the same time, this feels perfect. The problems show up when people do. Each problem below is pinned down by a test, so it is a fact about the code and not a guess.

## 1. Two people edit the same note at once: the screens disagree, for good

Alice and Bob both edit note 1 before they have heard about each other's edit.

|                                     | Alice's screen   | Bob's screen       | Server         |
| ----------------------------------- | ---------------- | ------------------ | -------------- |
| Alice types "Alice was here"        | Alice was here   |                    |                |
| Bob types "Bob was here"            |                  | Bob was here       |                |
| Server gets Alice's edit, relays it |                  | **Alice was here** | Alice was here |
| Server gets Bob's edit, relays it   | **Bob was here** |                    | Bob was here   |

Alice ends up looking at Bob's text, Bob at Alice's, and the server at Bob's. Nothing ever repairs it, because every screen already "finished" its own update. The tests in Step 3 pinned this down (`server/tests/relay-limits.test.ts`, removed in Step 4 together with the code it tested).

Even if the screens did agree, the edit sends the **whole text**, so the last writer wins and the other person's typing is lost. Merging two people typing into one note needs a data structure built for it (a CRDT).

## 2. Going offline loses your work

When the connection drops, the board keeps working locally and the status shows "Offline". But nothing reaches the server. On reconnect the server sends its snapshot, which **replaces** the screen, so everything done while offline is gone. Pinned down by tests in Step 3 (removed in Step 4 with the code).

## 3. The server forgets everything

Boards live in the server's memory and a room is dropped when its last person leaves. Restart the server, or have everyone close the tab, and the board is empty. Fixed by saving to a database in Step 6.

## 4. It sends far more than it needs to

- Dragging sends one message per pointer movement, so dozens per second.
- Every keystroke sends the note's whole text.

Fine for a demo, wasteful with many people. A sync library sends small deltas instead.

## Try it yourself

1. `npm run dev`, then open a board link (create one on http://localhost:3100) in two windows side by side. Add, drag, edit and recolor in one and watch the other. This is the part that works.
2. Open a third window after adding a few notes. It shows the same board straight away.
3. Stop the server (Ctrl+C) and type in a note. The status turns red and says "Offline". Start the server again with `npm run dev -w server`. The board comes back **empty**: limit 3 (the server forgot the board) and limit 2 (your offline typing was thrown away).

## What Step 4 changes

Yjs replaces "send actions, apply in arrival order" with a structure that **always merges** to the same result, whatever order changes arrive in, including changes made offline. The limits above turn into tests that expect everyone to agree.
