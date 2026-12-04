# Design note: promo codes

Status: proposal, no code written yet.

Staff create promo codes (e.g. `SPRING10`) giving a percentage or fixed amount off, with an expiry date and a maximum number of uses. A parent can apply a code when booking. Expired, used-up or unknown codes are refused with a clear reason.

Standards relied on (from the Meko datapack): R01 money, R02 dates, R03 logging, R04 SQL, R05 migrations, R06 tests, R07 naming, R09 body validation, R10 ids, ADR-002 db access, ADR-003 route modules, ADR-007 error format. Each is cited where it applies.

## Endpoints

New route module `src/routes/promo-codes.ts`, registered in `src/routes/index.ts` (ADR-003). Paths are plural kebab-case (R07).

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/promo-codes` | staff | Create a code |
| GET | `/promo-codes` | staff | List codes with `usesCount` |
| GET | `/promo-codes/:code` | staff | Fetch one by code text |

Changed: `POST /bookings` accepts an optional `promoCode`. No separate "apply" endpoint, so a code is only ever consumed together with a booking.

### POST /promo-codes

Body is read with `readBody` and a schema (R09).

```json
{ "code": "SPRING10", "percentOff": 10, "expiresOn": "2027-04-30", "maxUses": 50 }
```

or `"amountOffPence": 500` instead of `percentOff`. Exactly one of the two is required.

Response `201`:

```json
{
  "id": "prm_8f3k2m9q0a1z",
  "code": "SPRING10",
  "percentOff": 10,
  "amountOffPence": null,
  "expiresOn": "2027-04-30",
  "maxUses": 50,
  "usesCount": 0,
  "createdAt": "2026-12-04T03:14:15.000Z"
}
```

### POST /bookings (changed)

Body gains `promoCode?: string` (`'string?'` in the schema). Response `201` gains two fields; both are always present so clients need no special case:

```json
{ "id": "bkg_...", "sessionId": "ses_...", "childId": "chd_...", "status": "confirmed",
  "pricePence": 1125, "discountPence": 125, "promoCode": "SPRING10", "createdAt": "..." }
```

`pricePence` stays the amount the parent owes after discount, so the existing "paid once payments cover `price_pence`" logic is unchanged. Without a code, `discountPence` is `0` and `promoCode` is `null`. `GET /bookings/:id` and the parent booking list return the same fields.

## Storage

One new migration, `migrations/0003_promo_codes.sql` (R05: new file, next number, existing migrations untouched, no DDL in TypeScript). All access goes through the db from the router context (ADR-002), with `?` placeholders (R04).

```sql
CREATE TABLE promo_codes (
  id TEXT PRIMARY KEY,                       -- newId('prm')
  code TEXT NOT NULL UNIQUE,                 -- stored upper-case
  percent_off INTEGER,                       -- 1..100, or NULL
  amount_off_pence INTEGER,                  -- > 0, or NULL
  expires_on TEXT NOT NULL,                  -- ISO date, last valid day (inclusive)
  max_uses INTEGER NOT NULL,                 -- > 0
  uses_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  CHECK ((percent_off IS NULL) <> (amount_off_pence IS NULL))
);

ALTER TABLE bookings ADD COLUMN promo_code_id TEXT REFERENCES promo_codes(id);
ALTER TABLE bookings ADD COLUMN discount_pence INTEGER NOT NULL DEFAULT 0;
```

- Money columns end `_pence` and are `INTEGER` (R01, R05). Timestamps are ISO `TEXT` ending `_at` (R05).
- `newId('prm')` for the id. `prm` must be added to the prefix list in `src/lib/ids.ts` (R10).
- Existing bookings get `discount_pence = 0` and a NULL code, so history is unaffected.
- Column names are snake_case in the db and mapped to camelCase in the route (R07).

## Rules and edge cases

Discount maths:
- Percentage: `discountPence = applyPercent(session.price_pence, percentOff)` from `src/lib/money.ts` (R01). No own rounding, no `toFixed`.
- Fixed: `discountPence = min(amountOffPence, session.price_pence)`. The price never goes below 0.
- `pricePence = session.price_pence - discountPence`. A 100% code gives a free booking (price 0), which is allowed.

Validation of a code at booking time, checked in this order:
1. Unknown code: no row matches (lookup is case-insensitive; codes are upper-cased on create and on lookup).
2. Expired: today (Europe/London) is after `expires_on`. The expiry day itself is still valid.
3. Used up: `uses_count >= max_uses`.

Atomicity and consumption:
- A use is counted only when a booking is actually created. Booking failures that happen first (404, wrong age band, already booked, session full) do not burn a use, so promo validation runs after those checks.
- Booking insert and use count are one transaction. The increment is a conditional update, `UPDATE promo_codes SET uses_count = uses_count + 1 WHERE id = ? AND uses_count < max_uses`. If it changes 0 rows, treat the code as used up and roll back, so two simultaneous bookings cannot exceed `maxUses`.
- One code per booking. Codes can be used by any parent, any number of times up to `maxUses`.

Creation rules:
- `code`: 3-20 characters, letters and digits only, unique. A duplicate is a 409.
- Exactly one of `percentOff` (integer 1-100) or `amountOffPence` (integer > 0).
- `maxUses`: integer >= 1. `expiresOn`: valid ISO date (`2027-04-30`), not in the past (R02).
- Codes are not edited or deleted in this version (see Out of scope). Staff retire a code by letting it expire.

Dates (R02): the API carries `expiresOn` as an ISO date. Any text a parent reads, such as the expired-code message, formats it with `formatUkDate()` from `src/lib/dates.ts`, e.g. "expired on 30/04/2027". Do not use `toLocaleDateString` or `Intl` outside `dates.ts`. Today's date comes from `src/lib/dates.ts` (add a helper there if none gives the London date).

Privacy and logging (R03, R08): log `promo.created` and `promo.applied` with IDs, counts and amounts only (`promoCodeId`, `bookingId`, `discountPence`). The code text itself is not personal data, but no parent details go in the log. Responses carry no new personal data.

## Error responses

All new and changed errors use RFC 9457 problem details through `sendProblem(res, status, title, detail?)` from `src/lib/problem.ts` (ADR-007), content type `application/problem+json`. The file does not exist yet, so the first change creates it using the exact text in ADR-007. `sendError` is deprecated, so new calls use `sendProblem`. Existing `sendError` calls in `POST /bookings` are left alone unless I am changing that line. I will keep the old calls rather than churn them.

```json
{ "type": "about:blank", "title": "Promo code expired", "status": 422, "detail": "SPRING10 expired on 30/04/2027" }
```

| Case | Status | Title | Detail (example) |
|---|---|---|---|
| Invalid body, bad code format, both or neither of percent/amount | 400 | Invalid request | field errors from `readBody` |
| Unknown code | 404 | Promo code not found | `No promo code "FOO"` |
| Expired | 422 | Promo code expired | `SPRING10 expired on 30/04/2027` |
| Used up | 422 | Promo code used up | `SPRING10 has been used the maximum number of times` |
| Duplicate code on create | 409 | Promo code already exists | `SPRING10 already exists` |

`title` is the machine-stable "clear reason" for clients to branch on. `detail` is for people. Using 422 for expired and used-up distinguishes "code understood but not usable" from a malformed request (400) and from the existing 409 booking conflicts. A refused code means no booking is created.

## Tests (R06)

New `test/promo-codes.test.ts` for the new route file, plus additions to `test/bookings.test.ts`. `node:test` and `node:assert/strict` only, using `startTestServer()` from `test/helpers.ts` over HTTP.

Promo code endpoints:
- Create percentage code returns 201 with expected shape. Create fixed-amount code also works.
- 400 when both or neither of percent and amount are given, bad `percentOff` (0, 101, 10.5), non-positive `maxUses`, malformed or past `expiresOn`.
- 409 on duplicate code, including different letter case.
- `GET /promo-codes/:code` finds a code case-insensitively. 404 for unknown.

Booking with a code:
- Percentage discount rounds half up via `applyPercent` (e.g. £10.50 at 15% gives a 158p discount).
- Fixed discount applies. Fixed discount larger than the price is capped, price 0.
- Response and `GET /bookings/:id` show `discountPence` and `promoCode`. Booking without a code shows `0` and `null`.
- Unknown code gives 404 problem+json, expired gives 422, used up gives 422. Content type is `application/problem+json` and `title` matches. No booking row is created in any of these.
- Code is valid on its expiry day and refused the day after.
- `uses_count` increments on success. After `maxUses` bookings the next is refused. A booking that fails (session full, already booked) does not consume a use.
- Concurrency: fire more simultaneous bookings than `maxUses` and assert exactly `maxUses` succeed.

`npm test` must pass before the work is done (R06).

## Out of scope / open questions

- **Authentication for staff endpoints.** The repo has no staff or parent auth today (nothing in `src/` references it, and the standards I searched did not mention it). Until the team decides, `/promo-codes` would be open to anyone who can reach the API. This needs a decision before release. Is there a standard or plan I missed?
- Editing, deactivating or deleting codes, per-parent limits, restricting a code to certain sessions, and stacking codes are not included.
- Whether a cancelled booking should give its use back. There is no cancellation endpoint yet, so this is deferred.
