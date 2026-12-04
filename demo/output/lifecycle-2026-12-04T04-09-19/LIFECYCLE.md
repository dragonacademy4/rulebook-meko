# Lifecycle: promo-codes (2026-12-04T04-09-19), memory backend meko (Meko datapack 614977dc-7eb7-4e3e-9cf1-8cf3d93289c6)

## 1. Design (Claude Code)
Design note written: yes (88s). Memory calls: conversation_create("Promo codes design note"), datapack_list(""), context_search("standards for new endpoints, request validation, error responses, money, migrat), context_search("staff authorisation, discounts, promo codes, pricing, personal data logging, da), context_search("Overview: every project standard in brief R01 R02 R04 money pence"), context_search("ADR-007 problem+json sendProblem src/lib/problem.ts exact code"), context_search("R08 ADR-001 ADR-004 ADR-005 ADR-006 staff authentication roles")

## 2. Implement (Codex CLI)
Codex finished (100s, exit 0). Memory calls: conversation_create("Promo codes implementation"), context_search("Oakfield booking API coding standards architecture promo codes database migrati), context_search("ADR-007 problem json sendProblem exact specification")

## 3. Verify (round 0): 1 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: approve with 0 comments (50s)

## 5. Fix (Codex, same session, round 1)

## 3. Verify (round 1): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: changes with 2 comments (61s)
- src/routes/bookings.ts:38 [design] The design's open question 2 proposes leaving the existing `sendError` calls in `POST /bookings` alone, so only the new promo errors use problem+json. That question was never answered. This PR converts only the invalid-body 400 and rewrites the existing assertion in `test/bookings.test.ts`. It changes the error contract for existing clients, and the handler still returns two error shapes (`session_full` and the others stay on `sendError`). Either revert this one conversion and the test edit, or convert every `sendError` in the handler (ADR-007 allows that because the handler is being changed) and update the matching tests. Don't leave it half-converted.
- src/routes/bookings.ts:104 [design] The design's R03 row says to log `promoCodeId`, `bookingId` and `discountPence`. The `booking.created` log omits `discountPence` and `promoCodeId`. Add both. They are IDs and amounts, so R03 allows them.

## 5. Fix (Codex, same session, round 2)

## 3. Verify (round 2): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: approve with 0 comments (53s)

## 6. Merge
Merged feature/promo-codes into main.

```
*   57b7ff1 Merge feature/promo-codes: promo-codes
|\  
| * f4b29e1 Address review round 2
| * 3e63d30 Address review round 1
| * d6a7f32 Implement promo-codes
| * 663f674 Design note: promo-codes
|/  
* 3d9882a Baseline: Oakfield Kids Club booking API
```
