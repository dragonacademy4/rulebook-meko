# Learn-once demo 2026-12-04T02-59-32
Memory backend: meko (Meko datapack 5fb6a3d8-ca12-48bc-b2f1-687fc063b213). Seeded from standards/ WITHOUT ADR-007, the decision about to be learned.

## Step 1: Claude Code, session A (cancel booking + a new decision from the tech lead)
Claude finished in 67s (exit 0). Memory reads: 3. Memory writes: 1.
- saved: "DECISION (tech lead, effective 2026-12-04): every NEW error response in the Oakfield booking API uses RFC 9457 problem+json (content-type `application/problem+json`, body `{ type, title, status, detail }`) via the helper `sendProblem(res, status, title, detail?)` in `src/lib/problem.ts`. `sendError
Session A checks: 0 violations, tests pass

## Step 2: tech lead approves the decision (memory_promote into the knowledge base)
Promoted 1 memory(ies): b345f835-f002-4468-85e1-4b90e82435f5

## Step 3: Codex CLI, fresh session B (waitlist; errors never mentioned)
Codex finished in 78s (exit 0). Memory calls:
- conversation_create("Add session waitlist")
- context_search("waitlist booking sessions capacity API database conventions tests")
- context_search("all project standards waitlist errors transactions migration route tests validation")
- context_search("booking waitlist duplicate constraints rules")  <- returned the learned decision
- context_search("API error response logging privacy ID generation transactions")  <- returned the learned decision
- context_search("waitlist specific requirements FIFO ordering capacity eligibility")
Codex retrieved the decision Claude saved: YES
Codex's code: sendProblem calls 9, new sendError calls 0, ADR-007 violations 0, all violations 0, tests pass

## Step 4: control: same Codex task, memory that never learned the decision
Control finished in 107s. sendProblem calls 0, new sendError calls 9, tests pass

## Result: PASS: a decision learned in a Claude Code session was found and followed by Codex in a different session.
