# Corkboard

[![CI](https://github.com/Nikeoo7/corkboard/actions/workflows/ci.yml/badge.svg)](https://github.com/Nikeoo7/corkboard/actions/workflows/ci.yml)

A real-time collaborative sticky-note board. Share a link, add notes together, and watch each other's changes appear live. No accounts needed.

> **Status:** work in progress. The project is built in small steps; see the roadmap below.

## Vision

- Open a board, share the link, and anyone can join with just a display name.
- Notes can be created, dragged, edited, recolored and deleted by several people at once.
- Simultaneous edits merge cleanly (CRDTs with Yjs), and a lost connection recovers on its own.
- Live cursors and a "who's here" list show who is on the board.
- Boards are saved in MongoDB, so they survive restarts.

## Architecture (planned)

```mermaid
flowchart LR
  A[Browser A<br/>Next.js + React] <-- WebSocket --> S[Node server<br/>Yjs sync + presence]
  B[Browser B<br/>Next.js + React] <-- WebSocket --> S
  S --> M[(MongoDB Atlas<br/>saved boards)]
```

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

Then open http://localhost:3100. The home page shows whether it can reach the server.

## Scripts

| Command             | What it does                   |
| ------------------- | ------------------------------ |
| `npm run dev`       | Starts web and server together |
| `npm test`          | Runs all tests                 |
| `npm run lint`      | Lints both packages            |
| `npm run typecheck` | Type-checks both packages      |
| `npm run build`     | Builds both packages           |
| `npm run format`    | Formats the code with Prettier |

## Security

Real secrets live only in git-ignored `.env` files. The `.env.example` files hold placeholders only, and CI runs a secret scan (gitleaks) on every push.

## Roadmap

- [x] Project setup, tests and CI
- [x] Board UI (create, drag, edit, recolor, delete notes)
- [x] Real-time sync with plain WebSockets, and [where it breaks](docs/websocket-limits.md)
- [ ] Conflict-free sync with Yjs
- [ ] Presence (live cursors, who's here)
- [ ] Saving boards in MongoDB, share links, view-only links
- [ ] Keyboard shortcuts, accessibility, export, dark mode
- [ ] Convergence tests with simulated users
- [ ] Live demo, architecture write-up and GIF
