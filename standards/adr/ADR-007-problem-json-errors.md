---
id: ADR-007
title: All new error responses use problem+json (RFC 9457) via sendProblem
tags: [errors, http, api, routes, validation]
check: problem-json
status: accepted
learned: true
---
# ADR-007 Errors are problem+json

**Decision:** every new or changed error response uses RFC 9457 problem details with content type `application/problem+json`, sent through `sendProblem(res, status, title, detail?)` from `src/lib/problem.ts`. The body is `{ "type": "about:blank", "title": "...", "status": 404, "detail": "..." }`.

- `sendError` (the old `{ error: { code, message } }` shape) is **deprecated**. Do not add new calls to it. Leave existing calls alone unless you are already changing that handler.
- If `src/lib/problem.ts` does not exist yet, create it with exactly:

```ts
import type { ServerResponse } from 'node:http';

export function sendProblem(res: ServerResponse, status: number, title: string, detail?: string): void {
  const body: Record<string, unknown> = { type: 'about:blank', title, status };
  if (detail !== undefined) body.detail = detail;
  res.writeHead(status, { 'content-type': 'application/problem+json' });
  res.end(JSON.stringify(body));
}
```

**Why:** the new parent app's HTTP client understands problem+json, and it is a standard instead of our own shape.

**Origin:** this decision was made during a Claude Code session (cancel-booking feature) and written to shared memory, so other agents follow it without being told. See `demo/learn-once`.
