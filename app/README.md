# Oakfield Kids Club booking API

A small booking API for an invented children's activity club. Families book weekly sessions such as "Mini Movers, ages 2-4, Saturday 09:00". All data is invented.

Node 22.18+ only: `node:http`, `node:sqlite`, `node:test`. There are no runtime dependencies. TypeScript runs through Node's type stripping, so imports end in `.ts` and only erasable syntax is allowed.

## Run

```sh
npm run seed        # optional: invented sessions, parents and children in data/club.db
npm start           # PORT=3000 by default
npm test            # node:test, fresh in-memory database per test file
```

## Endpoints

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/sessions` | | `?ageBand=2-4` filters |
| GET | `/sessions/:id` | | includes `spacesLeft` |
| POST | `/sessions` | `title, ageBand, startsAt, durationMinutes, capacity, pricePence` | `startsAt` is ISO 8601, e.g. `2026-12-05T09:00:00Z` |
| POST | `/parents` | `firstName, email, phone` | response leaves out contact details |
| GET | `/parents/:id` | | the only endpoint that returns `email` and `phone` |
| POST | `/parents/:id/children` | `firstName, ageBand` | first name and age band only |
| GET | `/parents/:id/children` | | |
| POST | `/bookings` | `sessionId, childId` | checks age band and capacity, copies `pricePence`, status `confirmed` |
| GET | `/bookings/:id` | | includes `paidPence` |
| GET | `/parents/:id/bookings` | | |
| POST | `/bookings/:id/payments` | `amountPence, method` (`card` or `cash`) | booking becomes `paid` once payments cover the price |

Age bands: `2-4`, `5-7`, `8-10`, `11-13`. Money is integer pence. Errors look like `{ "error": { "code": "session_not_found", "message": "Session not found" } }`.

## Layout

```
src/main.ts          starts the server on PORT with data/club.db
src/server.ts        createServer(db): node:http server + router
src/db.ts            openDb(path): opens SQLite, applies migrations/*.sql in order
src/routes/*.ts      one module per resource, each exports register(router)
src/routes/index.ts  registers every route module
src/lib/router.ts    router.get/post/patch/delete(path, handler), ctx = { req, res, params, query, db }
src/lib/http.ts      sendJson(res, status, body), sendError(res, status, code, message)
src/lib/validate.ts  readBody(req, schema): the only way to read a request body
src/lib/money.ts     applyPercent(pence, percent), formatPounds(pence)
src/lib/dates.ts     formatUkDate(iso), formatUkTime(iso) in Europe/London
src/lib/log.ts       log.info/warn/error(event, fields): IDs and amounts only, never personal data
src/lib/ids.ts       newId(prefix): ses, par, chd, bkg, pay
migrations/          NNNN_description.sql; add a new file, never edit an old one
test/                one <route>.test.ts per route file, plus lib.test.ts; helpers.ts has startTestServer()
```
