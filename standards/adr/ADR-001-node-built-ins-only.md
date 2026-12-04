---
id: ADR-001
title: Node built-ins only at runtime
tags: [architecture, dependencies, http, database]
check: deps
status: accepted
---
# ADR-001 Node built-ins only at runtime

**Decision:** the service runs on Node 22+ with no runtime npm dependencies. HTTP is `node:http`, the database is `node:sqlite`, tests are `node:test`. TypeScript runs through Node's built-in type stripping, so only erasable syntax is allowed (no `enum`, no `namespace`, no parameter properties). Do not add packages to `dependencies` in `app/package.json`.

**Why:** a volunteer-run club cannot keep up with dependency updates. Fewer moving parts, fewer security alerts.
