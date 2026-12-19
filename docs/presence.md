# Presence: who is here, and where their mouse is

Presence is the small, temporary information about **people** rather than about the board: a name, a color and a mouse position. It is what draws the colored circles in the toolbar and the moving pointers on the board.

## The idea in one picture

The board is a Yjs **document**. Presence is a second thing next to it, called **awareness**. Both travel over the same WebSocket, but they are kept apart.

|                 | Board (document)                      | Presence (awareness)               |
| --------------- | ------------------------------------- | ---------------------------------- |
| What it holds   | Notes: position, color, text          | Name, color, mouse position        |
| Lives for       | Until it is deleted (saved in Step 6) | Only while the person is connected |
| Merged how      | CRDT, every change kept               | Newest value from each person wins |
| Message type    | `0` (sync)                            | `1` (awareness)                    |
| Saved on server | Yes, from Step 6                      | Never                              |

Mouse positions change many times a second and mean nothing a minute later, so they do not belong in the saved board.

## What each person announces

```ts
{ name: 'Ada', color: '#2563eb', cursor: { x: 120, y: 80 } }   // cursor is null when the mouse is off the board
```

The cursor is in **board coordinates** (0 to 2400, 0 to 1600), not screen coordinates. That is why a pointer lands on the same note for everyone, even if their windows are different sizes or scrolled differently.

## How it flows

1. Your browser sets its own awareness state (`usePresence` in `web/src/lib/board/use-presence.ts`).
2. `y-websocket` sends it to the server as a type-1 message.
3. The server (`Room` in `server/src/realtime/rooms.ts`) applies it to the board's awareness and sends it to everyone in the room.
4. Other browsers receive it and draw a pointer and a circle.

Three more things the server does:

- **A newcomer is told who is already here** when they join, so they do not have to wait for people to move their mouse.
- **When a connection closes, everyone it announced is removed** and the others are told. A closed laptop disappears within seconds.
- **A person who stops sending "still here" signals disappears after 30 seconds** (the library does this on its own).

## Where it lives in the code

| File                                          | Job                                                              |
| --------------------------------------------- | ---------------------------------------------------------------- |
| `shared/src/presence.ts`                      | What a person looks like, the allowed colors, `sanitizePresence` |
| `server/src/realtime/rooms.ts`                | Relays awareness, tells newcomers, cleans up on leave            |
| `web/src/lib/board/use-presence.ts`           | Your name and color, the list of others, the throttled mouse     |
| `web/src/components/board/presence-bar.tsx`   | The colored circles and the name box                             |
| `web/src/components/board/remote-cursors.tsx` | The other people's pointers                                      |

## Your name and color

You start as `Guest 1234` with a random color. Changing the name in the toolbar saves your name and color in your browser (`localStorage`), so you keep them next time. Nothing about you is stored on the server.

## Safety

The server passes presence along without looking inside it, so a browser can send anything. The receiving browser therefore checks everything (`sanitizePresence`):

- the **color** must be one of eight fixed colors, because it ends up in the page's styles;
- the **name** has invisible and direction-flipping characters removed, extra spaces squeezed and its length cut to 24 characters;
- the **mouse position** must be two real numbers and is kept inside the board;
- anything unusable (for example a person with no name) is simply not shown.

Names are drawn as plain text, never as HTML.

## Limits you should know about

- A browser can claim to be anyone: names are not verified. There are no accounts until later, and even then a name is only a label.
- If you scroll the board without moving the mouse, other people see your pointer at the old spot until you move it.
- Pointers are not shown for people who are on the board but have not moved their mouse yet.
- A single connection can announce more people than it should. Limits per connection come with Step 6.

## Try it

Use two different browsers, or one normal and one private window (same-browser tabs also share presence directly, without the server).

1. Open the same board link in both. Each shows two circles, and moving the mouse in one moves a named pointer in the other.
2. Change your name in one. The other updates within a moment.
3. Close one window. Its circle and pointer disappear from the other.
4. Stop the server. The status shows _Offline_; start it again and the circles come back.
