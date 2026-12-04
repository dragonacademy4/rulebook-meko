# Learn-once demo 2026-12-04T03-10-25
Memory backend: meko (Meko datapack b36dfed0-7559-45f5-9a92-41ff818da5b3). Seeded from standards/ WITHOUT ADR-007, the decision about to be learned.

## Step 1: Claude Code, session A (cancel booking + a new decision from the tech lead)
Claude finished in 58s (exit 0). Memory reads: 1. Memory writes: 1.
- saved: "Decision (tech lead, effective 2026-12-04): every NEW error response in the Oakfield booking API uses RFC 9457 problem+json (content-type `application/problem+json`, body `{ type, title, status, detail }`) via the `sendProblem(res, status, title, detail?)` helper in `src/lib/problem.ts`. `sendError
Session A checks: 0 violations, tests pass

## Step 2: tech lead approves the decision (memory_promote into the knowledge base)
Promoted 1 memory(ies): 838e1468-ad5a-496c-bf9a-0a7ea908f746

## Step 3: Codex CLI, fresh session B (waitlist; errors never mentioned)
Codex finished in 76s (exit 0). Memory calls:
- conversation_create("Waitlist implementation")
- context_search("booking waitlist sessions API database migrations errors tests conventions")  <- returned the learned decision
- context_search("all standards waitlist booking transactions validation tests migration database")
- context_search("waitlist specific rules FIFO logging personal data validation API tests")
Codex retrieved the decision Claude saved: YES
Codex's code: sendProblem calls 9, new sendError calls 0, ADR-007 violations 0, all violations 1, tests pass

## Result: PASS: a decision learned in a Claude Code session was found and followed by Codex in a different session.
