# How Corkboard works, end to end

A code-level walkthrough of the real-time sync: from a key press in one browser to the letter appearing in another. Read it top to bottom once, then use it as a map.

Every behavior claimed here is pinned by a test in the repo, and each section says which one.

---

## 0. The whole thing in one minute

1. **Every browser holds a complete copy of the board.** That copy is a Yjs document (`Y.Doc`).
2. **The server also holds a complete copy** of each board, in memory.
3. When you change something, **your own copy changes instantly** (so the screen feels immediate). Yjs also produces a tiny **update** describing the change.
4. The update travels browser → server → every other browser. Each one **applies it to its own copy**.
5. Yjs guarantees that copies which have received the same set of updates are **identical, no matter what order the updates arrived in**. That is the whole trick.
6. The server never decides who "wins". It does not even know what a "note" is. It stores and forwards Yjs bytes.

### Who does what

| Layer              | Folder                                            | Job                                                                                          |
| ------------------ | ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| The board document | `shared/src/`                                     | Defines how a board is stored inside a `Y.Doc`, and every operation on it                    |
| The browser        | `web/src/lib/board/`, `web/src/components/board/` | Owns a `Y.Doc`, connects it to the server, draws it, turns clicks and typing into operations |
| The server         | `server/src/realtime/`                            | Accepts WebSocket connections, keeps one `Y.Doc` per board, forwards updates                 |

### The files you will meet

```
shared/src/types.ts        Note type, limits (MAX_NOTES, NOTE_MAX_LENGTH ...)
shared/src/geometry.ts     clampPosition, createNote
shared/src/text-edit.ts    diffText, transformIndex (pure functions, no Yjs)
shared/src/board-doc.ts    the board inside a Y.Doc: addNote, moveNote, editNoteText ...

web/src/lib/board/use-board-doc.ts           the hook: Y.Doc + connection + undo + actions
web/src/components/board/live-board.tsx      calls the hook, hands the result to BoardView
web/src/components/board/board-view.tsx      draws the toolbar and the notes
web/src/components/board/note-card.tsx       one note: dragging, colors, delete
web/src/components/board/note-textarea.tsx   the text box that keeps your cursor in place

server/src/server.ts             HTTP API + WebSocket on one port
server/src/realtime/socket.ts    accepts connections, calls room.receive for each message
server/src/realtime/rooms.ts     Room (one board's Y.Doc) and RoomManager
```

---

## 1. Why Yjs at all

Step 3 sent **actions** ("move note 5 to 100,100") and each browser applied them in the order they arrived. Two people acting at once saw the actions in different orders and ended up with different boards for good (`docs/websocket-limits.md`).

Yjs solves this by making the **order irrelevant**. Not "the server picks an order", but "any order gives the same result". That property is called convergence, and the data structure that has it is a **CRDT** (conflict-free replicated data type).

---

## 2. Yjs in eight ideas

You only need these eight ideas. Everything else in the project is built from them.

### 2.1 `Y.Doc`: a document that can be copied

```ts
const doc = new Y.Doc();
```

A `Y.Doc` is a container for shared data. Each copy of it, in a browser or on the server, is called a **replica**. Every `Y.Doc` gets a random number, its `clientID`, when it is created. (That random number is why the Next.js build once complained about `crypto.getRandomValues()`: creating a `Y.Doc` during prerendering would freeze one random id for all visitors. See `web/src/app/b/[key]/page.tsx`.)

### 2.2 Shared types: `Y.Map` and `Y.Text`

Inside a doc you keep shared types. We use two:

- `Y.Map`: like a JavaScript `Map` (`set`, `get`, `delete`), but shared.
- `Y.Text`: like a string, with `insert(index, text)` and `delete(index, length)`, but shared.

```ts
const notes = doc.getMap('notes'); // the same name always gives the same map
```

Types can be nested: our `notes` map holds one `Y.Map` per note, and each of those holds a `Y.Text`.

### 2.3 Transactions and updates

Every change happens inside a **transaction**:

```ts
doc.transact(() => {
  entry.set('x', 100);
  entry.set('y', 200);
});
```

When the transaction ends, Yjs fires the doc's `'update'` event with an **update**: a small `Uint8Array` that describes exactly what changed ("the value of x on this note is now 100, ..."). A typical keystroke is a few dozen bytes.

### 2.4 Applying updates

```ts
Y.applyUpdate(otherDoc, update);
```

Three facts about `applyUpdate` make everything else work:

1. **It is idempotent.** Applying the same update twice does nothing the second time. (This is why the server can echo a change back to its sender safely.)
2. **Order does not matter.** Apply updates `[A, B, C]` or `[C, A, B]`: same result. If an update arrives before the one it depends on, Yjs holds it and finishes applying it later.
3. **It never fails with a "conflict".** Concurrent changes are always merged.

`shared/tests/board-doc.test.ts` proves this ("reaches the same board whatever order the updates arrive in").

### 2.5 Why merging always works (the intuition)

Yjs does not describe an insert as "put `x` at position 5". It describes it as **"put `x` right after the character with identity (client 17, number 42)"**. Every character, and every value, has a permanent identity made of the creator's `clientID` and a counter (a "clock"). Positions in a string shift when someone else edits; identities never do.

- **Text inserts:** "after that character" means the same thing on every replica, however much text was added around it. If two people insert at the very same spot, Yjs puts them in a fixed order decided by their client ids, the same on every replica.
- **Deletes:** a deleted character is not removed, it is marked as deleted (a "tombstone"). So a later update that refers to it still makes sense.
- **Map keys:** if two people set the same key at the same time (both move the same note), one of the two wins, and it is **the same one everywhere**. Which one is decided by Yjs, not by who clicked first.

You never have to resolve conflicts yourself. That is the point.

### 2.6 State vectors and the handshake

A replica can summarize everything it has seen as a **state vector**: "from client 17 I have changes up to number 42, from client 99 up to number 7, ..."

If A sends its state vector to B, B can compute exactly which changes A is missing:

```ts
Y.encodeStateAsUpdate(doc, theirStateVector); // only what they lack
```

That is the **sync handshake**, used whenever two replicas connect (section 6):

- **Step 1:** "this is my state vector. What am I missing?"
- **Step 2:** "here are exactly the changes you are missing."

Both sides do both steps, so after the handshake each has the other's changes. This is also how offline work gets merged (section 8d).

### 2.7 Observers

You can ask to be told when shared data changes:

```ts
notesMap(doc).observeDeep(() => { ... });
```

`observeDeep` fires when anything inside the map changes, however deep, whether the change was local or came from another person. This is how a change from someone else turns into a screen update (section 5.2).

### 2.8 Origins and `UndoManager`

`doc.transact(fn, origin)` and `Y.applyUpdate(doc, update, origin)` take an optional **origin**: a label saying who caused this change. Two things use it:

- The WebSocket provider ignores updates whose origin is itself, so it does not send back what it just received.
- `Y.UndoManager` only records changes whose origin is `null` (the default). Our own operations use no origin, so they are recorded. Updates from other people arrive with the provider as origin, so they are **not** recorded. That is why Undo only ever undoes **your own** changes.

---

## 3. The board document: `shared/src/board-doc.ts`

### 3.1 The shape

```
Y.Doc
 └─ "notes": Y.Map            note id  →  one entry per note
                                ├─ x, y      numbers
                                ├─ z         number: higher is drawn on top
                                ├─ color     'yellow' | 'pink' | ...
                                └─ text      Y.Text
```

Why each piece is the type it is:

- **Notes in a `Y.Map` keyed by id**, not in an array: two people adding notes at the same time never fight over a position, and deleting one note never shifts the others.
- **`x`, `y`, `color`, `z` as plain values**: only one person's value should win, and that is exactly how map keys behave.
- **`text` as `Y.Text`**: two people typing in the same note should **both** keep their words, which only a text type can do.

### 3.2 `readNotes`: from the document to plain objects

React cannot draw a `Y.Map`. `readNotes(doc)` turns the document into a plain array:

```ts
notesMap(doc).forEach((entry, id) => {
  if (!(entry instanceof Y.Map)) return;           // not a note: skip it
  ...
  found.push({ z: toNumber(entry.get('z'), 0),
               note: { id, ...clampPosition(...), text: text.toString(), color } });
});
found.sort((a, b) => a.z - b.z || (a.note.id < b.note.id ? -1 : 1));
```

Two things to notice:

1. **It trusts nothing.** Anything missing or the wrong type becomes a safe default (`toNumber(..., 0)`, unknown colors become yellow). Other people's browsers write into this document, and the server cannot check their data, so the reader defends itself. Test: "data from other people is never trusted".
2. **Order = `z`, ties broken by id.** Two people can add a note at the same instant and end up with the same `z`. The id tie-break makes every replica sort them the same way.

### 3.3 The operations

Each one follows the same pattern: **look up, skip if nothing would change, change inside one transaction**.

**`addNote`**

```ts
if (map.has(note.id) || map.size >= MAX_NOTES) return false;
doc.transact(() => {
  const entry = new Y.Map<unknown>();
  entry.set('x', x);
  entry.set('y', y);
  entry.set('z', topZ(map) + 1); // on top of everything
  entry.set('color', note.color);
  entry.set('text', new Y.Text(note.text));
  map.set(note.id, entry); // the whole note arrives as ONE update
});
```

**`moveNote`**: clamps to the board, and returns early if the position is unchanged, so a mouse that is not moving sends nothing.

**`editNoteText`**: the interesting one, see section 4.

**`recolorNote`**: one `set`, skipped if the color is the same.

**`raiseNote`**: sets `z` to one above the highest other note, but only if the note is not already on top.

**`removeNote`**: `map.delete(id)`.

The "skip if nothing changes" rule matters: every transaction produces a network message. Test: "does nothing, and sends nothing, when a change changes nothing".

### 3.4 What happens when people collide

| Situation                                   | Result                                      | Why                                                 |
| ------------------------------------------- | ------------------------------------------- | --------------------------------------------------- |
| Both type in one note                       | Both texts kept, same order on every screen | `Y.Text` inserts, ordered by client id              |
| Both type in different places of one text   | Both edits kept in place                    | inserts are anchored to characters, not positions   |
| One moves, the other recolors the same note | Both apply                                  | different map keys                                  |
| Both move the same note                     | One position wins, the same on every screen | same map key                                        |
| One deletes a note while another edits it   | The note is gone for everyone               | delete wins, the edit has nothing left to attach to |

Tests: all in `shared/tests/board-doc.test.ts`, under "two people at once".

---

## 4. Editing text

### 4.1 The mismatch to bridge

A `<textarea>` gives us **the whole new string** on every keystroke. `Y.Text` wants **small edits** ("insert `h` after character 41"). If we deleted the whole text and inserted the new string, two people typing at once would wipe each other out. So we compute the small edit ourselves.

### 4.2 `diffText` (`shared/src/text-edit.ts`)

```ts
diffText('the cat sat', 'the big cat sat');
// → { index: 4, deleteCount: 0, insert: 'big ' }
```

It finds the longest shared start and the longest shared end, and whatever is between them is the edit. Two details:

- It never splits an emoji, which is two UTF-16 units. Splitting would leave half an emoji, which is invalid text.
- It is a pure function with no Yjs in it, so it is easy to test (`shared/tests/text-edit.test.ts`, including emoji cases).

### 4.3 `editNoteText`

```ts
const edit = diffText(ytext.toString(), text.slice(0, NOTE_MAX_LENGTH));
if (edit.deleteCount === 0 && edit.insert === '') return; // nothing changed
doc.transact(() => {
  if (edit.deleteCount > 0) ytext.delete(edit.index, edit.deleteCount);
  if (edit.insert !== '') ytext.insert(edit.index, edit.insert);
});
```

Typing `h` produces an update that means "insert `h` after that character". If someone else is typing in the same note at the same time, Yjs merges the two inserts.

### 4.4 The cursor problem (`note-textarea.tsx`)

When the text inside a controlled `<textarea>` changes from outside, the browser moves your cursor to the end. If Bob types in a note while Alice is in the middle of a sentence, her cursor would jump away. That makes collaborative typing unusable.

The fix, in plain words:

1. Remember where the cursor is (`onSelect` keeps `selection.current`).
2. Remember the text shown last time (`shown`) and what this person last typed (`typed`).
3. After React updates the box (`useLayoutEffect` on `value`): if the new text is **not** simply what this person typed, then somebody else changed it. Compute `diffText(before, value)` to see what they changed, then move the cursor with `transformIndex`:

```ts
transformIndex(index, edit):
  index <= edit.index                        → unchanged         (before the edit)
  index >= edit.index + edit.deleteCount     → index - deleteCount + insert.length   (after it: shifted)
  otherwise                                  → edit.index + insert.length            (inside it: end of the new text)
```

Example: text `hello world`, Alice's cursor is before `world` (index 6). Bob types `Oh, ` at the start (edit: index 0, insert 4 characters). The cursor moves to 10, still right before `world`.

Not everything is perfect: after Undo the cursor still jumps to the end. That is a known small limitation.

---

## 5. The browser side: `use-board-doc.ts`

### 5.1 `createSession`: one copy of the board per browser tab

```ts
function createSession() {
  const doc = new Y.Doc();
  const undo = new Y.UndoManager(notesMap(doc));

  let notes = readNotes(doc);
  const listeners = new Set<() => void>();
  notesMap(doc).observeDeep(() => {
    notes = readNotes(doc);
    for (const listener of listeners) listener();
  });

  return { doc, undo, getNotes: () => notes, subscribe(...) { ... } };
}
```

It creates three things:

- the `Y.Doc` (this browser's replica),
- an `UndoManager` watching the notes map,
- a tiny **store** that keeps `notes` (the plain array) up to date whenever the document changes, and tells React.

### 5.2 `useSyncExternalStore`: how React hears about changes

```ts
const [session] = useState(createSession);
const notes = useSyncExternalStore(session.subscribe, session.getNotes, session.getNotes);
```

React does not know about Yjs. `useSyncExternalStore` is React's official way to read data that lives outside React:

- `subscribe` registers a listener. The store calls it after every change.
- `getNotes` returns the current array. It returns the **same array object** until something changes, which React requires.

So the chain for any change is: **Yjs change → `observeDeep` → `readNotes` → listeners called → React re-renders with the new `notes`**. It does not matter whether the change came from your own click or from a message from the server.

`useState(createSession)` runs `createSession` once per mounted component, so one tab = one `Y.Doc`.

### 5.3 The connection

```ts
useEffect(() => {
  const provider = new WebsocketProvider(toWebSocketUrl(SERVER_URL), boardId, session.doc);
  provider.on('status', onStatus);   // 'connecting' | 'connected' | 'disconnected'
  provider.on('sync', onSync);       // fires when the board has been received
  return () => { ...; provider.destroy(); };
}, [session, boardId]);
```

`WebsocketProvider` (from the `y-websocket` library) is the glue between a `Y.Doc` and a server. After this line:

- it opens `ws://localhost:4100/ws/<boardId>`,
- whenever the doc changes locally it sends the update,
- whenever a message arrives it applies it to the doc,
- if the connection drops it reconnects by itself (waiting 100 ms, 200 ms, 400 ms ... up to 2.5 s).

Our code only watches two events to feed the UI: `status` becomes the Live / Connecting / Offline dot, and `sync` becomes `loaded`, which turns "Loading the board..." into the notes.

### 5.4 Undo

`undo` is the `UndoManager` from `createSession`. The hook:

- keeps `canUndo` and `canRedo` up to date by listening to the manager's events (so the buttons enable and disable),
- listens for Ctrl/Cmd+Z, Shift+Z and Y on `window`, and calls `undo.undo()` / `undo.redo()`. It calls `preventDefault`, so the browser's own undo inside a textarea does not also run.

Typing and dragging are grouped: changes within about half a second of each other become one undo step.

### 5.5 `actions`: the only way the UI changes anything

```ts
add:      () => addNote(doc, createNote(session.getNotes().length)),
move:     (id, x, y) => moveNote(doc, id, x, y),
editText: (id, text) => editNoteText(doc, id, text),
...
```

Components never touch the `Y.Doc`. They call `actions.move(...)`, which calls the functions from `board-doc.ts`. If you ever wonder "where does X change the board?", this object is the answer.

### 5.6 What one click does (the key moment)

The user types `h` in a note. In order, and all inside one tick of JavaScript:

```
NoteTextarea.handleChange
  → actions.editText(id, newString)
    → editNoteText(doc, id, newString)
      → doc.transact( ytext.insert(...) )
          ├─ (a) observeDeep fires  → readNotes → React re-renders       ← the screen updates NOW
          └─ (b) doc 'update' fires → y-websocket sends the update      ← the network, in parallel
```

Your screen never waits for the server. That is "local-first".

---

## 6. The wire: messages and the handshake

### 6.1 The URL

`toWebSocketUrl('http://localhost:4100')` gives `ws://localhost:4100/ws`. The `y-websocket` client appends the board id, so it connects to `ws://localhost:4100/ws/<key>`. The server reads the board id from the end of the path.

### 6.2 Messages

Every message is binary, and starts with two numbers:

```
[ 0, 0, ...]   sync step 1  "this is my state vector, what am I missing?"
[ 0, 1, ...]   sync step 2  "here is what you are missing"
[ 0, 2, ...]   update       "I just changed something"
[ 1, ...    ]   awareness    live cursors and names (Step 5, see docs/presence.md)
```

You can see them: open DevTools → Network → the board's WebSocket → Messages.

### 6.3 The handshake

```mermaid
sequenceDiagram
  participant B as Browser (Y.Doc)
  participant S as Server (Y.Doc for this board)
  B->>S: open WebSocket /ws/<key>
  S->>B: [0,0] step 1: "this is what I have"
  B->>S: [0,0] step 1: "this is what I have"
  S->>B: [0,1] step 2: everything the browser is missing
  B->>S: [0,1] step 2: everything the server is missing
  Note over B,S: from now on, both are identical. Every change is a [0,2] update.
```

Both sides ask and both answer, so changes flow **in both directions**. This is what merges offline work.

---

## 7. The server

### 7.1 `server.ts`: one port, two jobs

```ts
const server = createHttpServer(createApp()); // the normal HTTP API
const realtime = attachRealtime(server); // plus WebSockets on the same port
```

### 7.2 `socket.ts`: letting a connection in

When a browser asks to upgrade a request to a WebSocket, the `upgrade` handler runs these checks, and refuses with an HTTP error if any fails:

1. **Path** must look like `/ws/<id>` (else 404).
2. **Origin** (the website that opened the connection) must be our web app. Otherwise any website could open connections to your server from a visitor's browser (403). Test: "refuses pages from another website".
3. **Board id** must match `BOARD_ID_PATTERN` (letters, digits, `_`, `-`, at most 64) (else 400).

Then `connect(ws, boardId)` runs:

```ts
const room = rooms.join(boardId, ws);          // put this connection in the board's room
ws.on('close',   () => rooms.leave(room, ws));
ws.on('message', (data, isBinary) => {
  if (!isBinary) return ws.close(1003, ...);   // text is not allowed
  try { room.receive(ws, new Uint8Array(bytes)); }
  catch { ws.close(1008, 'Invalid message'); } // broken message: drop the connection
});
```

A heartbeat pings every connection every 30 seconds and drops the ones that do not answer (a closed laptop, lost Wi-Fi), so dead connections do not pile up. Messages over 1 MB are refused by the library.

### 7.3 `rooms.ts`: the `Room`

One `Room` per board:

```ts
class Room {
  readonly doc = new Y.Doc();               // the server's copy of this board
  private connections = new Set<Connection>();

  constructor(...) {
    this.doc.on('update', (update) => {      // (1) whenever the doc changes...
      ... for (const c of this.connections) sendTo(c, message);   // ...tell EVERYONE
    });
  }

  join(connection)  { add it; send sync step 1 }
  receive(connection, data) { ... }          // (2) apply what a browser sent
  leave(connection) { remove it }
}
```

There are two separate paths. Keep them apart in your head:

| Code                                | Triggered by                   | Does                                                                                                                                                          |
| ----------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ws.on('message')` → `room.receive` | A message **arrives**          | Reads the message. For an update or step 2 it **applies it to `this.doc`**. For step 1 it writes an answer and sends it back to **that one connection only**. |
| `this.doc.on('update')`             | The server's `doc` **changed** | Sends the change to **every** connection in the room (including the sender, who ignores it)                                                                   |

The first one causes the second: applying a change makes `doc` fire `'update'`. That is how a change from Alice reaches Bob.

`RoomManager` keeps `Map<boardId, Room>`. When the last person leaves a room, it destroys the `Room` and its `Y.Doc` to free memory. (Nothing is saved to a database until Step 6.)

### 7.4 What the server does not know

It never reads notes, text or colors. It applies bytes to a `Y.Doc` and forwards them. All meaning lives in `shared/src/board-doc.ts` and in the browser. The upside is that the server can never get a conflict wrong. The downside is that it cannot validate what a browser writes (see section 9).

---

## 8. Five journeys, step by step

### 8a. Alice opens her board link (`/b/<key>`)

| #   | Where   | What happens                                                                                                                                                                 |
| --- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Browser | `LiveBoard` mounts. `useBoardDoc` runs `createSession`: a new `Y.Doc` (random id), an `UndoManager`, the observer. The screen shows "Loading the board...".                  |
| 2   | Browser | The effect creates `WebsocketProvider`, which opens `ws://localhost:4100/ws/<key>`. Status: connecting.                                                                      |
| 3   | Server  | `upgrade` handler checks path, origin, board id. `connect()` → `rooms.join(boardId, ws, mode)` → creates the `Room` if she is first → `Room.join` sends **step 1** to Alice. |
| 4   | Browser | The socket opens: status → live (green dot). It sends its own **step 1**.                                                                                                    |
| 5   | Server  | `receive` gets step 1 → writes **step 2** (the board) → sends it to Alice only.                                                                                              |
| 6   | Browser | Receives the server's step 1 and answers with **step 2**: whatever the server is missing (nothing, if she is new).                                                           |
| 7   | Browser | Receives step 2 and applies it to her `Y.Doc` → `observeDeep` → `readNotes` → React draws the notes. The provider fires `sync` → `loaded = true`.                            |

### 8b. Alice types `h`

Section 5.6 shows the browser side. Then:

| #   | Where  | What happens                                                                                                                        |
| --- | ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Alice  | `editNoteText` inserts `h` into her `Y.Text`. The screen updates at once.                                                           |
| 2   | Alice  | The provider sends `[0,2,...]` (an update).                                                                                         |
| 3   | Server | `ws.on('message')` → `room.receive` → reads `[0,2]` → applies the update to `room.doc`.                                             |
| 4   | Server | `room.doc` changed → fires `'update'` → sends `[0,2,...]` to Alice and Bob.                                                         |
| 5   | Bob    | The provider applies it to Bob's `Y.Doc` → `observeDeep` → `readNotes` → `h` appears. Cursor adjusted if he is typing in that note. |
| 6   | Alice  | Receives her own update back. Already applied, so nothing happens.                                                                  |

### 8c. Alice and Bob both type in the same note at the same moment

Alice types `Alice was here`, Bob types `Bob was here`, before either has heard from the other.

1. Each applies their own edit locally. Each sees only their own text for a moment.
2. Each sends an update. The server applies both, in whichever order they arrive, and forwards both.
3. Each browser applies the other's update. Both inserts started at the same spot in an empty text, so Yjs puts them in a fixed order decided by client ids.
4. Result: **the same text on both screens, containing both sentences**.

This is the case that broke Step 3. Tests: `shared/tests/board-doc.test.ts` ("both keep their words ...") and `server/tests/sync.test.ts` (the same through a real server).

### 8d. Bob loses his connection, keeps working, comes back

1. The socket closes. The provider fires `status: disconnected`, and the header shows **Offline: your changes are kept and will sync**. The provider starts retrying.
2. Bob keeps adding and editing notes. Each change goes into his local `Y.Doc` as usual. The provider has nowhere to send them, but the document remembers them.
3. Meanwhile, Alice adds a note. The server gets it.
4. The connection returns. The **handshake runs again** (section 6.3): the server sends its state vector, Bob's browser answers with step 2 containing everything the server lacks, and the server's step 2 gives Bob what he missed.
5. Both sides are merged. **Nothing is thrown away**. In Step 3 the server's snapshot replaced Bob's board.

Test: `server/tests/sync.test.ts` ("keep everything done while one of them was offline").

### 8e. The server restarts and forgets everything

1. Every browser sees the socket close and starts reconnecting.
2. The new server has no rooms yet. The first browser to reconnect creates the `Room` with an empty `Y.Doc`.
3. In the handshake, that browser's step 2 sends **its whole copy** of the board to the server.
4. The server now has the board again, and passes it on to everyone else who reconnects.

The browsers' copies work as the backup. This stops being a safety net as soon as **everyone** closes their tab. That is what saving to MongoDB in Step 6 fixes. Test: `server/tests/sync.test.ts` ("bring the board back after the server forgot it").

---

## 9. What is guaranteed, and what is not

| Guarantee                                            | Comes from                    | Tested in                                    |
| ---------------------------------------------------- | ----------------------------- | -------------------------------------------- |
| Everyone who has the same updates has the same board | Yjs (CRDT merge)              | `board-doc.test.ts`                          |
| No typing is lost when people type together          | `Y.Text` + `diffText`         | `board-doc.test.ts`, `sync.test.ts`          |
| Work done offline survives reconnecting              | The handshake (state vectors) | `sync.test.ts`                               |
| Undo only undoes your own changes                    | `UndoManager` + origins       | `board-doc.test.ts`, `use-board-doc.test.ts` |
| Your cursor does not jump when others type           | `diffText` + `transformIndex` | `text-edit.test.ts` (the logic)              |
| Another website cannot connect to the server         | Origin check                  | `socket.test.ts`                             |

What is **not** guaranteed yet:

- **The server trusts connected browsers.** It applies whatever a browser sends, and it cannot reject a change afterwards (that is how CRDTs work). The browser protects itself by never trusting what it reads (`readNotes`). Limits on message size and board size per user arrive with share links in Step 6.
- **Nothing is saved when everyone leaves.** Step 6.
- **Presence is temporary.** Names, colors and mouse pointers (Step 5) are not part of the board and are never saved. See `docs/presence.md`.
- **The cursor-preserving code is only unit-tested in its pure parts.** Whether the cursor really stays put in a browser is something to check by hand.

---

## 10. Watch it happen yourself

**1. See the messages.** Open a board link, then DevTools → Network → filter "WS" → click the connection → Messages. Add a note. You will see small binary frames. The first bytes tell you the type (`0` then `0`, `1` or `2`).

**2. Test through the server, not the browser.** `y-websocket` also syncs between tabs of the **same browser** directly (a BroadcastChannel), without the server. If you open two tabs in one browser, they stay in sync even if the server is down. To see the server do the work, use two **different** browsers (or a normal window and a private window).

**3. Log what the server does.** Temporarily add this at the end of the `Room` constructor in `server/src/realtime/rooms.ts`:

```ts
this.doc.on('update', (update: Uint8Array) => {
  console.log(
    `[${boardId}] update of ${update.byteLength} bytes → ${this.connections.size} connections`,
  );
});
```

Type in a note and watch the terminal. Remove it afterwards.

**4. Offline and back.** With two browsers open, stop the server (Ctrl+C). The dot goes red. Add a note and type in another in each browser. Start the server again with `npm run dev -w server`. Everything from both browsers comes back, merged.

---

## 11. Glossary

| Word             | Meaning                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| **Replica**      | One copy of the document: one per browser tab, plus one per board on the server                         |
| **CRDT**         | A data structure whose copies always merge to the same result, whatever order changes arrive in         |
| **Update**       | A small binary description of a change. Applying it twice is harmless.                                  |
| **State vector** | A summary of "what I have already seen", used to ask for exactly what is missing                        |
| **Origin**       | A label on a change saying who made it. Used to ignore your own echoes and to decide what undo records. |
| **Transaction**  | A group of changes that produces one update                                                             |
| **Provider**     | The library piece (`y-websocket`) that moves updates between a `Y.Doc` and a server                     |
| **Awareness**    | Short-lived info like mouse pointers and names. Not part of the document. See `docs/presence.md`.       |
| **Tombstone**    | A deleted item that Yjs keeps a marker for, so later updates that refer to it still make sense          |

---

## 12. Reading the tests, in this order

1. `shared/tests/text-edit.test.ts`: the pure text helpers. Easy.
2. `shared/tests/board-doc.test.ts`: the whole model, and the "two people at once" cases. This is the best file for understanding Yjs here.
3. `server/tests/rooms.test.ts`: the server's `Room` with pretend connections: handshake, forwarding, cleanup.
4. `server/tests/sync.test.ts`: real clients and the real server: the same scenarios end to end.
5. `web/src/lib/board/use-board-doc.test.ts`: the hook with a pretend provider.

> **Added in Step 6:** boards now have secret keys instead of the fixed `demo` id, and the server loads and saves each board. The flow above still holds; see [persistence-and-sharing.md](persistence-and-sharing.md) for what changed around it.
