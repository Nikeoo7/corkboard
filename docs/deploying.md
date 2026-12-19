# Putting Corkboard online

Corkboard is **not deployed yet**. This page says what it would take, so the choice is made once and written down.

## The two pieces

| Piece  | Needs                                                           | Where it can run                          |
| ------ | --------------------------------------------------------------- | ----------------------------------------- |
| Server | A process that stays running and keeps WebSockets open          | A host that runs real servers (see below) |
| Web    | Next.js pages; only talks to the server from the visitor's page | Any Next.js host, for example Vercel      |

The server cannot live on "serverless" hosting (functions that start per request): a WebSocket is one long conversation, and serverless functions end.

## Choosing a host for the server (checked December 2026)

| Host    | Free, no card?               | Catch                                                     |
| ------- | ---------------------------- | --------------------------------------------------------- |
| Render  | Yes, a free web service      | Sleeps after 15 idle minutes; waking takes about a minute |
| Railway | Only a one-time trial credit | Not free for long                                         |
| Fly.io  | No, a card is required       | -                                                         |

Prices and limits change, so check the host's page before relying on this table. Render was the only option that fit "free, no card, WebSockets".

**What sleeping means here.** Boards are saved in MongoDB, so nothing is lost. People connected at that moment are dropped and reconnect by themselves when the server wakes. Edits made in the meantime wait in each browser and merge afterwards. The cost is the slow first visit.

## Settings the server needs

| Variable        | Value online                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`      | `production` (the server then refuses to start without a database)                                                       |
| `MONGODB_URI`   | The Atlas connection string. A secret: type it into the host's settings page only                                        |
| `MONGODB_DB`    | `corkboard`                                                                                                              |
| `CLIENT_ORIGIN` | The web app's exact address, for example `https://your-app.example`. Both the API and the WebSocket refuse other origins |
| `TRUST_PROXY`   | `1` on hosts with one proxy in front (most do). Without it the rate limit sees every visitor as the same address         |

`PORT` is usually set by the host. Build with `npm install && npm run build -w shared -w server`, start with `npm run start -w server`. The health check address is `/api/health`.

The web app needs one variable: `NEXT_PUBLIC_SERVER_URL`, the server's public address. It is read when the web app is built, so change it and rebuild.

## Atlas

In Atlas, the network list allows only the addresses that connect. A host with changing addresses (free hosts usually) cannot be listed one by one, so allowing all addresses (`0.0.0.0/0`) becomes necessary. That is a real step down from the current setup, where only your own address is allowed. If you do it, keep the database user limited to `readWrite` on the `corkboard` database only, and use a long password.

## Known limits online

- **One server only.** Boards live in the memory of the process that opened them. A second server would give two separate copies of a board.
- The rate limiter counts in memory, so it resets when the server restarts.
- A board's saved size is checked at save time (2 MB).
- Names are not verified; anyone with a link can type any name.
