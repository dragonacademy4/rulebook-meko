# Rulebook original build spec

> Kept for transparency: the spec the build started from on 4 Dec 2026 (02:30 UK), before Meko was found to be open source. Where it differs from the code, the code and README are right. Meko replaced the planned stand-in as the main backend.

Rulebook is our entry to ContextCon Challenge 01 "One Memory, Every Coding Agent": a real sample service, its standards as one shared-memory datapack, two different coding agents (Claude Code and Codex CLI) connected to that memory over MCP, a learn-once demo, a scripted lifecycle and a before/after benchmark.

Repo root: `/home/dylan/cloud-work/projects/comp-contextcon/repo` (this becomes the public GitHub repo `rulebook`). Node 22.23 is installed. TypeScript runs with Node's built-in type stripping (`node file.ts` works; imports MUST use `.ts` extensions; only erasable syntax: no enums, namespaces, parameter properties). `node:sqlite` works (prints an ExperimentalWarning; run with `--no-warnings`). FTS5 is available in node:sqlite.

Root `package.json` (workspace root, `"type": "module"`, private) has the only devDependency: `typescript` (for `tsc --noEmit` type checks and the AST checks). No other npm packages anywhere unless agreed.

## Layout
```
repo/
  package.json            root scripts: test, typecheck, check, bench, demo
  tsconfig.json           noEmit, allowImportingTsExtensions, erasableSyntaxOnly, strict, module nodenext
  app/                    Oakfield Kids Club booking API (the sample service; invented data only)
  standards/              rules/*.md and adr/*.md with YAML-ish frontmatter (id, title, tags, check, status, learned)
  memory/                 memory store interface, local SQLite store, Meko adapter, MCP stdio server, datapack builder
  checks/                 one AST/static check per rule; CLI reports violations as JSON
  agents/                 how each coding agent is connected (MCP config templates, AGENTS.md / CLAUDE.md snippets)
  demo/                   learn-once demo + lifecycle (design -> implement -> test -> review -> merge)
  bench/                  tasks, runner, results, report + chart
  bin/                    small CLIs (bash or node .ts)
  docs/                   architecture, results, video script
```

## The sample service (app/)
Invented children's activity club "Oakfield Kids Club". Families book weekly sessions (e.g. "Mini Movers, ages 2-4, Saturday 09:00").

- `app/package.json`: `"type": "module"`, scripts `start` = `node --no-warnings src/main.ts`, `test` = `node --no-warnings --test test/*.test.ts`, `seed` = `node --no-warnings src/seed.ts`. No dependencies.
- `src/main.ts` starts `createServer()` from `src/server.ts` on PORT (default 3000) with db `data/club.db`.
- `src/server.ts`: `createServer(db)` returns a `node:http` Server; uses `src/lib/router.ts`.
- `src/db.ts`: `openDb(path)` opens `DatabaseSync`, enables foreign keys, applies `migrations/*.sql` in filename order, tracking applied ones in `schema_migrations`.
- `src/lib/router.ts`: tiny router: `router.get/post/patch/delete(path, handler)`, `:param` segments, query parsing, 404 fallback via `sendError(res, 404, 'not_found', 'Route not found')`. Handler gets `ctx = { req, res, params, query, db }` and may be async.
- `src/lib/http.ts`: `sendJson(res, status, body)` and `sendError(res, status, code, message)` which writes `{ error: { code, message } }`. (sendError is the legacy shape; ADR-007 is a later decision. The baseline app must NOT contain `src/lib/problem.ts` or any problem+json code.)
- `src/lib/validate.ts`: `readBody(req, schema)` reads + JSON-parses the body, validates fields against a schema like `{ name: 'string', ageBand: 'string', quantity: 'int?' }` (types: string, int, bool, plus `?` optional), returns `{ ok: true, value } | { ok: false, errors: string[] }`.
- `src/lib/money.ts`: `applyPercent(pence, percent)` (round half up to whole pence), `formatPounds(pence)` -> `£12.50`.
- `src/lib/dates.ts`: `formatUkDate(iso)` -> `04/12/2026`, `formatUkTime(iso)` -> `16:30` in Europe/London.
- `src/lib/log.ts`: `log.info/warn/error(event, fields)` writes one JSON line to stdout (silenced when NODE_ENV=test). Only file allowed to use console.
- `src/lib/ids.ts`: `newId(prefix)` -> `bkg_` + 12 random base36 chars (uses node:crypto). Comment lists prefixes: ses, par, chd, bkg, pay.
- Routes (each `export function register(router)`), all registered in `src/routes/index.ts`:
  - `sessions.ts`: GET /sessions (list, optional ?ageBand=), GET /sessions/:id (includes `spacesLeft`), POST /sessions (create: title, ageBand, startsAt ISO, durationMinutes, capacity, pricePence).
  - `parents.ts`: POST /parents (firstName, email, phone), GET /parents/:id (only place returning email/phone).
  - `children.ts`: POST /parents/:id/children (firstName, ageBand), GET /parents/:id/children.
  - `bookings.ts`: POST /bookings (sessionId, childId) checks capacity and age band, stores price_pence copied from session, status 'confirmed'; GET /bookings/:id; GET /parents/:id/bookings.
  - `payments.ts`: POST /bookings/:id/payments (amountPence, method 'card'|'cash') records payment; booking becomes 'paid' when payments >= price.
- Migrations: `migrations/0001_initial.sql` (sessions, parents, children, bookings), `migrations/0002_payments.sql` (payments). Columns snake_case, money `_pence INTEGER`, timestamps `_at TEXT`.
- `src/seed.ts`: a few invented sessions/parents/children (first names only).
- Tests in `test/<route>.test.ts` (node:test + node:assert/strict) using `test/helpers.ts` `startTestServer()` -> `{ baseUrl, close, db }` with a fresh `:memory:` db and port 0. Happy path + error path per endpoint. Plus `test/lib.test.ts` for money/dates/validate/ids.
- The baseline app MUST follow every rule in `standards/` (zero violations from `checks/`), use `sendError` for errors (legacy), and must not contain `cancel` endpoints, waitlists, refunds, discounts, attendance, coaches, reports or confirmation messages (those are benchmark tasks).
- Code style: small, plain, readable. 2-space indent, single quotes, semicolons.

## Checks (checks/)
- `checks/cli.ts --app <dir> [--baseline <dir>] [--run-tests] [--json]`: runs every check against an app directory. Prints a table or JSON `{ violations: [{ rule, check, file, line, message }], counts: { R01: n, ... }, testsPassed: bool|null }`. Exit 0 always for --json (callers read counts), exit 1 on violations otherwise.
- Baseline-aware checks need `--baseline` (a pristine copy of app/): migrations edited, new route files without tests, problem-json (more `sendError(` calls than baseline).
- One file per check in `checks/rules/<check>.ts` exporting `{ id, rule, run(ctx) }`. Use the `typescript` compiler API for AST parsing (import from 'typescript').
- Each check has a self-test with a planted violation and a clean case in `checks/test/`.

## Memory (memory/)
- `memory/store.ts`: interface `MemoryStore { search(query, limit?), get(id), list(), write(entry), remove(id) }`, entry = `{ id, kind: 'rule'|'decision'|'note', title, tags: string[], body, source, createdAt, author }`.
- `memory/local-store.ts`: SQLite + FTS5 store at `RULEBOOK_MEMORY_DB` (default `.rulebook/memory.db` under repo root).
- `memory/meko-store.ts`: same interface backed by Meko's MCP endpoint (streamable HTTP JSON-RPC). Tool names and auth from research in `../research/MEKO-AND-RULES.md`.
- `memory/datapack.ts`: parses `standards/**/*.md` frontmatter + body into entries; `bin/datapack build|seed|export`.
- `memory/mcp-server.ts`: zero-dependency MCP stdio server (JSON-RPC 2.0, newline-delimited; protocol version 2025-06-18; supports initialize, notifications/initialized, tools/list, tools/call, ping). Tools: `search_memory {query, limit?}`, `get_memory {id}`, `list_memory {}`, `remember {title, body, tags?, kind?}` (returns the new id, e.g. `DEC-001`). Every call appended as a JSON line to `RULEBOOK_MEMORY_LOG` if set (time, tool, args, agent from `RULEBOOK_AGENT`, result ids). Store chosen by `RULEBOOK_MEMORY_BACKEND=local|meko`.
