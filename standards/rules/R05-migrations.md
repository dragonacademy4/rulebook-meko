---
id: R05
title: Schema changes only through new numbered migrations
tags: [database, migrations, schema]
check: migrations
---
# R05 Schema changes only through new numbered migrations

- Every schema change is a **new** file in `migrations/` named `NNNN_snake_case_description.sql`, numbered one higher than the last (e.g. `0004_add_waitlist.sql`).
- Never edit a migration that already exists. They have run in production.
- No `CREATE TABLE`, `ALTER TABLE` or `DROP TABLE` in TypeScript. `src/db.ts` applies migrations in order; that is the only place schema is touched.
- Money columns end `_pence` (see R01). Timestamps are `TEXT` ISO 8601 and end `_at`.

**Why:** editing an old migration means production and fresh databases silently differ.
