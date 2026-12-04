---
id: R07
title: Naming conventions
tags: [naming, style, json, files]
check: naming
---
# R07 Naming

- Files in `src/` and `test/` are kebab-case: `waitlist-entries.ts`, not `waitlistEntries.ts`.
- JSON request and response fields are camelCase: `sessionId`, `pricePence`. Database columns are snake_case: `session_id`, `price_pence`. Map between them in the route; never send a snake_case key to a client.
- Route paths are plural nouns, kebab-case: `/sessions/:id/waitlist-entries`.

**Why:** the parent app and the coaches' app both rely on camelCase JSON.
