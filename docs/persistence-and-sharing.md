# Saving boards, share links and view-only links

This is Step 6. Before it, a board lived only in the server's memory and everyone shared one fixed board. Now boards are saved, and each one has its own secret links.

## The idea in one picture

Think of a locker room.

- The **server's memory** is the table where people are working on the board right now. It is fast.
- **MongoDB** is the locker where the board is kept overnight. It is slow, but it survives a restart.
- A **key** is what you hold to open a locker. Each board has two keys: one lets you change things, the other lets you only look.

## What is saved

One document per board in the `boards` collection:

| Field         | What it holds                                                             |
| ------------- | ------------------------------------------------------------------------- |
| `editKeyHash` | A fingerprint (SHA-256) of the edit key. The edit key itself is not kept. |
| `viewKey`     | The view key, as it is. The edit page has to show it again.               |
| `state`       | The whole board as one Yjs update (bytes).                                |

Why a fingerprint? If someone could read the database, they still could not open an edit link. The view key is kept as it is because it gives less power and the owner needs to see it again.

What is not saved: names, colors and mouse pointers. They are temporary by design.

## Keys

A key is 16 random bytes written as 22 URL-safe characters. It is made by the server (`server/src/boards/keys.ts`). There is nothing to guess: 16 random bytes is far too many to try.

There is one address style, `/b/<key>`. The web app asks `GET /api/boards/<key>` what the key allows. The answer is `edit` (with the view key, so the Share button can show it) or `view` (and never the edit key).

## When a board is saved

`server/src/realtime/saver.ts` saves the board:

- **A moment after a change** (2 seconds). Typing makes many changes, so waiting avoids one save per letter.
- **At least every 10 seconds** while changes keep coming.
- **When the last person leaves**, and **when the server shuts down**.
- If a save fails, it **tries again** every 5 seconds. The board stays in the server's memory until it is saved, so nothing is lost while the database is down.

Only one save runs at a time, and the whole board is saved each time (simple and safe for small boards).

## When a board is loaded

When the first person opens a board, the server loads it from MongoDB before answering. If loading fails, the connection is refused (and the browser tries again later). The reason: if the server opened an empty board instead, the next save would overwrite the real board with nothing. Refusing is the safe choice.

Messages that arrive while the board is loading wait in a small queue (up to 100).

## View-only is enforced by the server

Hiding the buttons is not security: anyone can write their own browser code. So the server itself ignores edits from a view connection. A view connection may ask for the board and share its name and pointer, but its edit messages are dropped. The web app also disables the controls, only so the screen does not mislead the visitor.

## Limits

| Limit                                             | What happens                         |
| ------------------------------------------------- | ------------------------------------ |
| More than 100 messages per second                 | The connection is closed (code 1008) |
| One connection claiming 5+ identities             | The connection is closed (code 1008) |
| More than 30 new boards per hour from one address | `429 Too Many Requests`              |
| A board larger than 2 MB                          | Not saved (a warning is logged)      |

## Setting up MongoDB Atlas

1. Use your existing cluster, but make a **new database user** just for Corkboard, allowed to read and write only the `corkboard` database.
2. Under Network Access, allow your own IP address (not everywhere).
3. Put the connection string in `server/.env` as `MONGODB_URI=...` and keep `MONGODB_DB=corkboard`. This file is git-ignored. Never paste the connection string into chat, an issue or a commit.

Without `MONGODB_URI` (in development only), boards are kept in memory and the server prints a warning. In production the server refuses to start without it.

## Known limits

- **One server only.** Two servers would each hold their own copy of a board and overwrite each other. Fine for this project; a bigger setup needs a shared pub/sub layer.
- **The rate limiter sees the proxy's address** when the server is behind a proxy, until `trust proxy` is set (Step 9, with hosting).
- **Names are not verified.** Anyone can call themselves anything.
- **No "recent boards" list.** There are no accounts, so keep your links (the edit link is the only way back in to change the board).
- **Board size is only checked when saving.**

## Where the code is

| File                                      | What it does                                     |
| ----------------------------------------- | ------------------------------------------------ |
| `server/src/boards/keys.ts`               | Makes keys and fingerprints                      |
| `server/src/boards/store.ts`              | The store interface, and the in-memory store     |
| `server/src/boards/mongo-store.ts`        | The MongoDB store                                |
| `server/src/realtime/saver.ts`            | Save soon, but not on every change               |
| `server/src/realtime/rooms.ts`            | Loads and saves boards, drops edits from viewers |
| `server/src/realtime/socket.ts`           | Checks the key, queues messages while loading    |
| `server/src/routes/boards.ts`             | `POST /api/boards`, `GET /api/boards/:key`       |
| `web/src/app/b/[key]/page.tsx`            | The board page                                   |
| `web/src/components/board/share-menu.tsx` | The Share button and its two links               |

## Tests

- `server/tests/store.test.ts`: the same rules checked against the memory store and a real (throwaway) MongoDB.
- `server/tests/saver.test.ts`, `rooms.test.ts`: saving, loading, failures, view-only.
- `server/tests/sync.test.ts`: a board survives a server restart; a viewer's edits are ignored.
- `web/src/components/board/live-board.test.tsx`, `share-menu.test.tsx`: opening links and sharing.
