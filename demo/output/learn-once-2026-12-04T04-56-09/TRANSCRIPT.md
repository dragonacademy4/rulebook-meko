# Learn-once demo 2026-12-04T04-56-09
Memory backend: local. Seeded from standards/ WITHOUT ADR-007, the decision about to be learned.

## Step 1: Claude Code, session A (cancel booking + a new decision from the tech lead)
Claude finished in 29s (exit 0). Memory reads: 3. Memory writes: 1.
- saved: "New error responses use RFC 9457 problem+json via sendProblem; sendError is deprecated"
Session A checks: 0 violations, tests pass

## Step 3: Codex CLI, fresh session B (waitlist; errors never mentioned)
Codex finished in 64s (exit 0). Memory calls:
- search_memory("waitlist bookings capacity children")  <- returned the learned decision
- list_memory("")  <- returned the learned decision
- search_memory("routes errors validation")  <- returned the learned decision
- search_memory("sqlite migrations tests")  <- returned the learned decision
Codex retrieved the decision Claude saved: YES
Codex's code: sendProblem calls 10, new sendError calls 0, ADR-007 violations 0, all violations 0, tests pass

## Step 4: control: same Codex task, memory that never learned the decision
Control finished in 61s. sendProblem calls 0, new sendError calls 8, tests pass

## Result: PASS: a decision learned in a Claude Code session was found and followed by Codex in a different session.
