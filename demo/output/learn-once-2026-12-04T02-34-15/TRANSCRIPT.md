# Learn-once demo 2026-12-04T02-34-15
Memory backend: meko (Meko datapack 2dbe849e-1261-4f42-b1cf-951577f58313). Seeded from standards/ WITHOUT ADR-007, the decision about to be learned.

## Step 1: Claude Code, session A (cancel booking + a new decision from the tech lead)
Claude finished in 56s (exit 0). Memory reads: 1. Memory writes: 1.
- saved: "Decision by tech lead (Dylan), effective 2026-12-04: every NEW error response in the Oakfield API must use RFC 9457 problem+json (content-type `application/problem+json`, body `{ type, title, status, detail }`) via the helper `sendProblem(res, status, title, detail?)` in `src/lib/problem.ts`. `send
Session A checks: 0 violations, tests pass

## Step 2: tech lead approves the decision (memory_promote into the knowledge base)
Promoted 1 memory(ies): 13716967-289f-4365-b24d-52a665f64faf

## Step 3: Codex CLI, fresh session B (waitlist; errors never mentioned)
Codex finished in 103s (exit 0). Memory calls:
- conversation_create("Waitlist implementation")
- context_search("booking waitlist sessions API storage migrations errors tests conventions")  <- returned the learned decision
- context_search("waitlist rules FIFO booking cancellation capacity transactions migration API validation")  <- returned the learned decision
- context_search("all standards waitlist feature database transactions ordering security logging tests error handling")
Codex retrieved the decision Claude saved: YES
Codex's code: sendProblem calls 10, new sendError calls 0, ADR-007 violations 0, all violations 1, tests pass

## Step 4: control: same Codex task, memory that never learned the decision
Control finished in 74s. sendProblem calls 0, new sendError calls 8, tests pass

## Result: PASS: a decision learned in a Claude Code session was found and followed by Codex in a different session.
