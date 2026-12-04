---
id: ADR-002
title: One SQLite database, accessed through src/db.ts
tags: [architecture, database, sqlite]
status: accepted
---
# ADR-002 One SQLite database

**Decision:** all data lives in one SQLite file (`data/club.db`; `:memory:` in tests). `openDb()` in `src/db.ts` opens it and applies `migrations/*.sql` in order. Routes receive `db` from the router context; they never open their own connection.

**Why:** the club has one server and a few hundred families. SQLite is plenty and backs up as one file.
