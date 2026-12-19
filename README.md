# Corkboard

[![CI](https://github.com/Nikeoo7/corkboard/actions/workflows/ci.yml/badge.svg)](https://github.com/Nikeoo7/corkboard/actions/workflows/ci.yml)

A real-time collaborative sticky-note board. Share a link, add notes together, and watch each other's changes appear live. No accounts needed.

> **Status:** feature-complete and tested; not hosted online yet (see [docs/deploying.md](docs/deploying.md)). To try it, run it locally in two minutes (below).

![Corkboard demo: adding, dragging and recoloring notes, then switching to dark mode](docs/demo.gif)

## Vision

- Create a board, share its link, and anyone can join with just a display name. A separate view-only link lets people watch without being able to change anything.
- Notes can be created, dragged, edited, recolored and deleted by several people at once.
- Simultaneous edits merge cleanly (CRDTs with Yjs), and a lost connection recovers on its own.
- Live cursors and a "who's here" list show who is on the board.
- Boards are saved in MongoDB, so they survive restarts.
- Usable from the keyboard and with a screen reader, with light and dark themes, and export to Markdown or JSON.

## Architecture

```mermaid
flowchart LR
  A[Browser A<br/>Next.js + React<br/>Yjs document] <-->|WebSocket| S[Node server<br/>Yjs document per board]
  B[Browser B<br/>Next.js + React<br/>Yjs document] <-->|WebSocket| S
  S <-->|save and load| M[(MongoDB Atlas<br/>boards and share keys)]
```

Every browser keeps a full copy of the board as a Yjs CRDT, so edits made at the same time (or offline) merge to the same result for everyone. Names, colors and mouse pointers travel the same way but are temporary and never saved ([docs/presence.md](docs/presence.md)). The server saves each board to MongoDB shortly after it changes, and every board has an edit link and a view-only link ([docs/persistence-and-sharing.md](docs/persistence-and-sharing.md)). How it works: [docs/crdt-sync.md](docs/crdt-sync.md) (overview) and [docs/how-it-works-end-to-end.md](docs/how-it-works-end-to-end.md) (a code-level walkthrough).

## Project layout

| Folder    | What it is                                                             |
| --------- | ---------------------------------------------------------------------- |
| `web/`    | Next.js + React + Tailwind front end (port 3100)                       |
| `server/` | Node + Express + TypeScript server, HTTP API and WebSocket (port 4100) |
| `shared/` | Board logic and message formats used by both web and server            |

## Getting started

Needs Node 22 or newer. `npm install` also builds the `shared` package (the `prepare` script).

```bash
npm install
cp server/.env.example server/.env
cp web/.env.example web/.env.local
npm run dev
```

Then open http://localhost:3100 and press **Create a board**. Use **Share** to copy the edit link or the view-only link, and open it in a second window to see the live board.

Without a database, boards are kept in the server's memory and disappear when it stops (the server prints a warning). To keep them, set `MONGODB_URI` in `server/.env` (a MongoDB Atlas database, ideally one made only for this project) and optionally `MONGODB_DB`. Never commit that file.

## Scripts

| Command                    | What it does                                                                 |
| -------------------------- | ---------------------------------------------------------------------------- |
| `npm run dev`              | Starts web and server together                                               |
| `npm test`                 | Runs all tests (the first run downloads a small MongoDB for the store tests) |
| `npm run test:convergence` | Runs only the simulated-people tests                                         |
| `npm run lint`             | Lints both packages                                                          |
| `npm run typecheck`        | Type-checks both packages                                                    |
| `npm run build`            | Builds both packages                                                         |
| `npm run format`           | Formats the code with Prettier                                               |

## Testing

The interesting part: random "people" edit copies of a board over a bad network, and every copy must end up identical. Each run is repeatable from a seed, and CI runs hundreds of seeds. See [docs/testing.md](docs/testing.md).

## Security

Real secrets live only in git-ignored `.env` files. The `.env.example` files hold placeholders only, and CI runs a secret scan (gitleaks) on every push.

## Roadmap

- [x] Project setup, tests and CI
- [x] Board UI (create, drag, edit, recolor, delete notes)
- [x] Real-time sync with plain WebSockets, and [where it breaks](docs/websocket-limits.md)
- [x] Conflict-free sync with Yjs, with per-person undo ([how](docs/crdt-sync.md))
- [x] Presence: live cursors, names and a "who's here" list ([how](docs/presence.md))
- [x] Saving boards in MongoDB, share links, view-only links ([how](docs/persistence-and-sharing.md))
- [x] Keyboard shortcuts, accessibility, export, dark mode ([how](docs/polish.md))
- [x] Convergence tests with simulated users, run in CI ([how](docs/testing.md))
- [x] Production settings (`TRUST_PROXY`), deploy guide ([how](docs/deploying.md))
- [x] Demo GIF
