# Lifecycle: promo-codes (2026-12-04T03-13-43), memory backend meko (Meko datapack b3e06e8c-6a02-4182-b62a-381a019575cb)

## 1. Design (Claude Code)
Design note written: yes (83s). Memory calls: conversation_create("Promo codes design note"), context_search("API endpoint conventions, request/response shapes, error responses"), context_search("database migrations, schema, money and currency storage"), context_search("testing standards, design note documentation format, staff authorization, dates), context_search("overview every project standard in brief"), context_search("R01 money pence integer discount rounding"), context_search("tests required, staff-only endpoints authentication, ids and concurrency transa)

## 2. Implement (Codex CLI)
Codex finished (109s, exit 0). Memory calls: conversation_create("Promo codes implementation"), context_search("coding standards architecture conventions booking API promo codes pricing migra), context_search("ADR-007 exact sendProblem implementation R09 validation R02 dates R03 logging")

## 3. Verify (round 0): 1 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: approve with 2 comments (64s)
- src/routes/promo-codes.ts:29 [design] Non-blocking. The design lists these endpoints as staff-only, but the repo has no auth, so POST/GET /promo-codes are open to anyone who can reach the API. The design's open-questions section already flags this as needing a decision before release. It is not a defect in this PR, but it needs a follow-up ticket.
- test/promo-codes.test.ts:52 [R06] Non-blocking. The design says tests should assert that no booking row is created when a code is refused. They only check the status and title. Optionally add a bookings-count check for the 404, expired and used-up cases.

## 5. Fix (Codex, same session, round 1)

## 3. Verify (round 1): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: changes with 1 comments (66s)
- src/routes/bookings.ts:46 [ADR-007] This PR changes the POST /bookings handler, and ADR-007 says to leave existing sendError calls alone only unless you are already changing that handler. The handler now mixes problem+json (400, promo 404/422) with the deprecated { error: { code, message } } shape at lines 46, 49, 52, 55 and 60 (session_not_found, child_not_found, wrong_age_band, already_booked, session_full). Convert them to sendProblem and update the affected tests. The design note's 'leave them alone' plan goes further than the ADR allows. The same endpoint should not return two error formats.

## 5. Fix (Codex, same session, round 2)

## 3. Verify (round 2): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: changes with 2 comments (54s)
- src/routes/bookings.ts:100 [ADR-007] This PR changes the GET /bookings/:id handler. Its SELECT now joins promo_codes and it returns the new fields. ADR-007 only allows leaving existing sendError calls alone if you are not changing that handler, and round 1 applied the same reading to POST /bookings. The handler still returns the deprecated { error: { code, message } } shape for booking_not_found. Convert it to sendProblem(res, 404, 'Booking not found') and update the assertions in test/bookings.test.ts:74 and test/payments.test.ts:43.
- src/routes/bookings.ts:110 [ADR-007] GET /parents/:id/bookings is also changed in this PR. Its query now LEFT JOINs promo_codes and returns the new fields. It still uses the deprecated sendError for parent_not_found. Convert it to sendProblem(res, 404, 'Parent not found') and update the assertion in test/parents.test.ts:42. Note that test/children.test.ts:31 asserts the same code but belongs to the children route, so leave that one alone.

## 6. Merge
Not merged: approved=changes, violations=0, tests=true.

```
* ca18e28 Address review round 2
* 5e6e7a6 Address review round 1
* cdc1925 Implement promo-codes
* b98ec70 Design note: promo-codes
* 4a6decd Baseline: Oakfield Kids Club booking API
```
