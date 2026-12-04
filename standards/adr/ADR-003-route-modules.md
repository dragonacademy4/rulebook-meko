---
id: ADR-003
title: Routes are small modules registered in src/routes/index.ts
tags: [architecture, routes, http]
status: accepted
---
# ADR-003 Route modules

**Decision:** each resource has one file in `src/routes/` that exports `register(router)` and adds handlers with `router.get/post/patch/delete(path, handler)`. Paths use `:param` segments. `src/routes/index.ts` imports every module and calls `register`. A handler gets `ctx` = `{ req, res, params, query, db }` and replies with `sendJson(res, status, body)`.

**Why:** a new volunteer developer can find any endpoint by its resource name.
