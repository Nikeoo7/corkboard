# Testing, and the simulated people

This is Step 8. The question it answers: **how do we know that everyone always ends up seeing the same board?** Unit tests check one thing at a time. A board shared by many people has too many possible orders of events to think of by hand, so we let a computer try thousands of them.

## The layers

| Layer                    | Where                                | What it checks                                                         |
| ------------------------ | ------------------------------------ | ---------------------------------------------------------------------- |
| Board rules              | `shared/tests/board-doc.test.ts` ... | One change at a time: add, move, edit, undo, limits                    |
| **Convergence (copies)** | `shared/tests/convergence.test.ts`   | Many people, a bad network, random edits: all copies must be identical |
| Server                   | `server/tests/*.test.ts`             | Saving, loading, view-only, limits, the database store                 |
| **Convergence (server)** | `server/tests/convergence.test.ts`   | The same, with real connections to the real server                     |
| Web                      | `web/src/**/*.test.tsx`              | Screens, keyboard, themes, export, with a pretend connection           |

## What "converge" means

Everybody has their own copy of the board. People edit their copy while others do the same. Messages travel late, out of order, twice, or not at all for a while. **Convergence** means that once all messages have arrived, every copy is exactly the same. Yjs promises this. The tests do not trust the promise; they try to break it.

## Simulated people

A simulated person is a copy of the board plus a random way of editing it: add a note, type something (including new lines, accents, other scripts and emoji), move, recolor, bring to front, delete, undo, redo.

Everything random comes from a **seed**: a number that decides every "random" choice. The same seed always gives the same edits. That is what makes a failure fixable: instead of "it failed once", you get "seed 173 fails".

```bash
CONVERGENCE_SEED=173 npm test -w shared       # run only seed 173
CONVERGENCE_SEEDS=300 npm test -w shared      # seeds 1 to 300
npm run test:convergence                      # only the convergence tests, in both packages
```

## Level 1: copies over a bad network (`shared`)

No server, no timing. `simulate(seed, options)` in `shared/tests/helpers/network.ts`:

1. Two to four people each keep a copy.
2. Each round, everybody makes a few random edits on their own copy.
3. The updates are sent to everyone else, but the "network" delivers them in a **random order**, **holds some back** until later rounds, and **delivers some twice**.
4. People sometimes go **offline** for a few rounds. Their edits wait, and nothing reaches them.
5. At the end the network heals, everything left is delivered, and the test checks that **all copies are identical**.

It also checks that a **newcomer** gets the same board three ways (replaying every update in a random order, asking for what they are missing, receiving one whole copy), that notes stay on the board with a real color, and that saving then loading gives the same board.

Because nothing waits for real time, this is fast: about 40 milliseconds per simulation. CI runs 300 seeds of each case.

## Level 2: the real server (`server`)

`SimulatedUser` (`server/tests/helpers/simulated-user.ts`) is a copy of the board connected to the real server with the same client library the browser uses. The scenarios:

- two people editing at once;
- four people, one offline for a while and one whose connection breaks suddenly;
- one person returning after a long time offline;
- **the server restarting** in the middle, while people keep working;
- what is **saved in the database** equals the board everyone sees;
- a **viewer** (view-only link) who edits their own copy anyway: nothing they do reaches anyone.

After each scenario, the test checks that everyone agrees, waits a moment to be sure nothing is still on its way, and then connects a **newcomer** who must get the same board from the server.

Real timing makes these slower (about 0.3 to 0.5 seconds each), so CI runs 40 seeds. The edits each person makes depend only on the seed, but how they interleave depends on timing, so a failure may need a few repeats of its seed to show up again.

## Do these tests really test anything?

A test that can never fail is worth nothing. Two checks:

- **The harness itself is tested**: the same seed gives the same board, different seeds give different boards, and a comparison of two different boards says "different".
- **We broke the server on purpose** (once, by hand, not kept in the code). With view-only turned off, the viewer test failed and listed the notes that leaked. With one in five messages dropped, the convergence tests failed with a message naming the seed and how many notes each person had.

## What the simulation found

1. **Copies were "different" when they were not.** Two copies can store the same notes in a different order inside. The comparison now sorts first (`snapshot` in `shared/src/simulation.ts`).
2. **The same seed gave different boards.** Yjs gives every copy a random id, and that id decides how two people's simultaneous typing at the same spot is ordered. The simulated people now use fixed ids.
3. **A known limit of undo.** If somebody deletes a note while somebody else moves it, and the first person then presses undo, the note comes back **without its position or color** (more rarely without its text). Everyone still sees the same thing, and the board reads missing values as safe defaults (top-left corner, yellow). Seen in the simulations with undo turned on, never with it off. A fix would be to mark notes as deleted instead of removing them, which changes how boards are stored, so it was left for later.

## What is not tested

- **Real browsers.** The web tests use a pretend connection and a simulated page (jsdom). There are no end-to-end tests in a real browser, such as Playwright.
- **Several servers at once.** The server assumes one process (see [persistence-and-sharing.md](persistence-and-sharing.md)).
- **Very large boards** or very slow networks.
- **Screen readers.** The keyboard and announcements are tested as code, not listened to.

## In CI

| Job         | Runs                                                             |
| ----------- | ---------------------------------------------------------------- |
| Shared      | lint, typecheck, tests (10 seeds), build                         |
| Server      | lint, typecheck, tests (2 seeds of the server simulation), build |
| Web         | lint, tests, build, typecheck                                    |
| Convergence | 300 seeds of the copies, then 40 seeds of the real server        |
| Formatting  | Prettier                                                         |
| Secret scan | gitleaks                                                         |

The shared package had no CI job before this step, so its tests were only run on a developer's machine.
