---
id: R06
title: Every route file has a test file and the suite passes
tags: [testing, routes, ci]
check: tests
---
# R06 Every route has tests

- Every file `src/routes/<name>.ts` has a matching `test/<name>.test.ts`.
- Tests use `node:test` and `node:assert/strict` only. No Jest, Vitest or Mocha.
- Tests start the app with `startTestServer()` from `test/helpers.ts` (fresh in-memory database each time) and call it over HTTP.
- Cover the happy path and at least one error path for every new endpoint.
- `npm test` must pass before a change is done.

**Why:** the club changes fees and sessions every term. Tests are how we change things on a Friday without breaking Saturday's bookings.
