---
id: R09
title: Request bodies are validated with readBody and a schema
tags: [validation, http, input, routes]
check: validation
---
# R09 Validate every request body

- Read bodies with `readBody(req, schema)` from `src/lib/validate.ts`. The schema is a plain object such as `{ childId: 'string', quantity: 'int?' }`.
- Never call `JSON.parse` in `src/routes/`. Never read `req` streams yourself.
- Invalid input is a 400 using the project's error helper (see ADR-007).

**Why:** one place to harden input handling.
