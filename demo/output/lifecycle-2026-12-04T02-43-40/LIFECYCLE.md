# Lifecycle: promo-codes (2026-12-04T02-43-40), memory backend meko (Meko datapack ecabe73d-4562-4066-8317-0dcf9553457d)

## 1. Design (Claude Code)
Design note written: yes (89s). Memory calls: conversation_create("Promo codes design note"), context_search("API endpoint conventions, request/response shapes, error responses"), context_search("database migrations, storage, money amounts, dates"), context_search("testing standards, authorization for staff endpoints, design docs"), context_search("overview every project standard in brief R01 R02 R03 R04 money"), context_search("staff authentication authorization roles, validation, ids, dates"), context_search("staff-only endpoints authentication")

## 2. Implement (Codex CLI)
Codex finished (106s, exit 0). Memory calls: conversation_create("Promo codes implementation"), context_search("Oakfield booking API coding standards architecture promo codes bookings migrati), context_search("ADR-007 problem response exact implementation"), context_search("R01 R02 money dates helpers"), context_search("R09 validation body errors R03 logging"), context_search("ADR-002 ADR-003 migrations routing")

## 3. Verify (round 0): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: changes with 3 comments (51s)
- src/routes/bookings.ts:41 [ADR-007] The POST /bookings handler is being changed, and ADR-007 says every new or changed error response uses sendProblem. Existing sendError calls are only left alone if the handler isn't being touched. This handler still has sendError at lines 41, 48, 51, 54, 57 and the session_full check. The result is two error shapes on one endpoint. The design's open question 4 recommends leaving them, but the standard says to convert them. Convert them all to sendProblem and update the existing bookings tests that assert the old shape. Alternatively, get an explicit decision from the team that overrides ADR-007 and record it.
- src/routes/bookings.ts:40 [ADR-007] Invalid-body errors are split by string matching: a message starting with 'promoCode ' gets problem+json, and every other readBody error gets the old sendError shape. A single bad request can return either shape depending on which field failed. This hack goes away once all errors in the handler use sendProblem.
- migrations/0003_promo_codes.sql:5 [R01] The `value` column holds money (integer pence) when type = 'fixed', but R01 says SQL columns holding money end in `_pence`. The same applies to the TypeScript `value` and the `promo.value` pence usage in bookings.ts. The design left this as open question 3 and it was never resolved. Split it into `percent_off` and `amount_off_pence`, or get an explicit sign-off that a polymorphic column is acceptable. Since the migration is new and unreleased, changing it now is cheap.

## 5. Fix (Codex, same session, round 1)

## 3. Verify (round 1): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: changes with 1 comments (56s)
- src/routes/bookings.ts:108 [ADR-007] The GET /bookings/:id handler is changed in this PR: its SQL now joins promo_codes, and it returns the new discountPence and promoCode fields. ADR-007 says existing sendError calls are left alone only if the handler is not being changed. This handler still returns the deprecated `{ error: { code, message } }` shape for 'booking_not_found', so the PR now mixes two error shapes across the changed bookings endpoints. Convert it to sendProblem(res, 404, 'Booking not found') and update the matching test assertion. The alternative is a recorded decision that overrides ADR-007 for this case.

## 5. Fix (Codex, same session, round 2)

## 3. Verify (round 2): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: approve with 0 comments (48s)

## 6. Merge
Merged feature/promo-codes into main.

```
*   a5be493 Merge feature/promo-codes: promo-codes
|\  
| * 2b94a1f Address review round 2
| * a130652 Address review round 1
| * 42b097c Implement promo-codes
| * 498b275 Design note: promo-codes
|/  
* ab5ea1a Baseline: Oakfield Kids Club booking API
```
