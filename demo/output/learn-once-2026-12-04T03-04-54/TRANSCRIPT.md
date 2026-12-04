# Learn-once demo 2026-12-04T03-04-54
Memory backend: meko (Meko datapack c08159ee-0e1f-46c2-adc5-70efd1da2070). Seeded from standards/ WITHOUT ADR-007, the decision about to be learned.

## Step 1: Claude Code, session A (cancel booking + a new decision from the tech lead)
Claude finished in 58s (exit 0). Memory reads: 1. Memory writes: 1.
- saved: "Decision (tech lead, 2026-12-04, effective immediately): every NEW error response in the Oakfield booking API uses RFC 9457 problem+json (content-type `application/problem+json`, body `{ type, title, status, detail }`) via the helper `sendProblem(res, status, title, detail?)` in `src/lib/problem.ts
Session A checks: 0 violations, tests pass

## Step 2: tech lead approves the decision (memory_promote into the knowledge base)
Promoted 1 memory(ies): b7ab3e71-ff0a-475e-bc59-436edad62efb

## Step 3: Codex CLI, fresh session B (waitlist; errors never mentioned)
Codex finished in 98s (exit 0). Memory calls:
- conversation_create("Waitlist implementation")
- context_search("booking waitlist sessions API database coding conventions testing")
- context_search("all standards waitlist bookings transactions errors validation migrations tests")  <- returned the learned decision
- context_search("waitlist requirements ordering duplicate validation")
- context_search("API error response logging personal information tests")  <- returned the learned decision
- context_search("database transactions concurrent booking")
Codex retrieved the decision Claude saved: YES
Codex's code: sendProblem calls 9, new sendError calls 0, ADR-007 violations 0, all violations 2, tests pass

## Result: PASS: a decision learned in a Claude Code session was found and followed by Codex in a different session.
