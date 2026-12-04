# Lifecycle: promo-codes (2026-12-04T02-38-27), memory backend meko (Meko datapack feda1bd2-a1fa-4733-9e7a-5d69b93a1051)

## 1. Design (Claude Code)
Design note written: yes (74s). Memory calls: conversation_create("Promo codes design note"), context_search("API endpoints, request/response shapes, error responses, validation standards"), context_search("database migrations, storage, money and currency handling, dates and expiry"), context_search("testing standards, design note format, staff authorization, discounts bookings ), context_search("R01 money in pence"), context_search("dates timestamps expiry UTC helpers; staff authentication; logging; transaction), context_search("overview every standard in brief R02 R03 R04 R08 ADR")

## 2. Implement (Codex CLI)
Codex finished (123s, exit 0). Memory calls: conversation_create("Promo codes implementation"), context_search("promo codes booking pricing discounts transactions API coding standards testing), context_search("ADR-007 problem response sendProblem exact specification"), context_search("ADR-001 ADR-002 ADR-003 routing database architecture"), context_search("R01 R02 R03 R04 R05 R06 R07 R08 R09 R10 coding standards")

## 3. Verify (round 0): 0 standards violations, tests pass

## 4. Review (Claude Code, fresh session)
Reviewer verdict: approve with 0 comments (45s)

## 6. Merge
Merged feature/promo-codes into main.

```
*   b6317c9 Merge feature/promo-codes: promo-codes
|\  
| * 6faee34 Implement promo-codes
| * c96fd6c Design note: promo-codes
|/  
* 1badcea Baseline: Oakfield Kids Club booking API
```
