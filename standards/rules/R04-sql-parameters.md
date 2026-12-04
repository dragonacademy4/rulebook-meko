---
id: R04
title: SQL is always parameterised
tags: [database, sql, security]
check: sql-params
---
# R04 SQL is always parameterised

- Every query is a prepared statement with `?` placeholders: `db.prepare('SELECT * FROM bookings WHERE id = ?').get(id)`.
- Never build SQL with template literal substitutions (`${}`) or string concatenation of values. Not even for numbers, not even "safe" values.
- Keep SQL in the route or repository file that uses it; no query builders or ORMs.

**Why:** SQL injection, and the reviewer should be able to read every query as written.
