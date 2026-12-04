# Design note: promo codes

Status: implemented; review decisions below supersede the original open questions on storage and error responses.

Staff create promo codes (e.g. `SPRING10`) giving a percentage or fixed amount off, with an expiry and a maximum number of uses. A parent applies a code when booking. Expired, used-up and unknown codes are refused with a clear reason.

Standards relied on (from the Meko datapack): R01, R02, R03, R04, R05, R06, R07, R09, R10, ADR-002, ADR-003, ADR-007. Each is cited where it applies.

## Endpoints

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/promo-codes` | staff | Create a code |
| GET | `/promo-codes` | staff | List codes with usage |
| POST | `/bookings` | parent | Existing endpoint, gains optional `promoCode` |

Route paths are plural kebab-case nouns (R07). The new module is `src/routes/promo-codes.ts`, exporting `register(router)` and added to `src/routes/index.ts` (ADR-003). The `POST /bookings` change goes in `src/routes/bookings.ts`.

### POST /promo-codes

Request (read with `readBody` and a schema, R09; camelCase, R07):

```json
{ "code": "SPRING10", "type": "percent", "value": 10, "expiresAt": "2027-04-30T22:59:59Z", "maxUses": 50 }
```

- `type` is `percent` or `fixed`.
- `value` is a whole percent (1–100) for `percent`, or integer pence for `fixed` (R01).
- `expiresAt` is an ISO instant (R02). It is checked with `isIsoInstant`.
- `maxUses` is an integer of at least 1.

`readBody` schema: `{ code: 'string', type: 'string', value: 'int', expiresAt: 'string', maxUses: 'int' }`. Range and enum checks happen in the handler, as `payments.ts` does for `amountPence`.

Response `201`:

```json
{ "id": "prm_8f3k2m9q0a1z", "code": "SPRING10", "type": "percent", "value": 10,
  "expiresAt": "2027-04-30T22:59:59Z", "maxUses": 50, "usedCount": 0, "createdAt": "2026-12-04T10:00:00Z" }
```

### GET /promo-codes

Response `200`: `{ "promoCodes": [ <same shape as above>, ... ] }`, ordered by `created_at, id`.

### POST /bookings (changed)

Request gains an optional field: `{ "sessionId": "...", "childId": "...", "promoCode": "spring10" }` (`promoCode: 'string?'`).

Response `201` gains `discountPence` and `promoCode`:

```json
{ "id": "bkg_...", "sessionId": "ses_...", "childId": "chd_...", "status": "confirmed",
  "pricePence": 1350, "discountPence": 150, "promoCode": "SPRING10", "createdAt": "..." }
```

- `pricePence` is the amount payable after discount. The existing payment logic compares payments against `price_pence`, so it keeps working unchanged.
- Without a code, `discountPence` is `0` and `promoCode` is `null`.
- `GET /bookings/:id` and `GET /parents/:id/bookings` return the same two fields through `toBooking`.

## Storage

One new migration, `migrations/0003_promo_codes.sql` (R05: new numbered file, never edit 0001/0002; snake_case columns, `_pence` money, `_at` ISO TEXT timestamps). It is applied by `src/db.ts` only (ADR-002). No DDL in TypeScript.

```
promo_codes
  id            TEXT PRIMARY KEY            -- newId('prm')
  code          TEXT NOT NULL UNIQUE        -- stored upper-case
  type          TEXT NOT NULL               -- 'percent' | 'fixed'
  percent_off       INTEGER                -- percent for percent codes
  amount_off_pence  INTEGER                -- pence for fixed codes
  expires_at    TEXT NOT NULL
  max_uses      INTEGER NOT NULL
  used_count    INTEGER NOT NULL DEFAULT 0
  created_at    TEXT NOT NULL

bookings (ALTER TABLE, in the migration)
  discount_pence    INTEGER NOT NULL DEFAULT 0
  promo_code_id     TEXT REFERENCES promo_codes(id)    -- NULL when no code used
```

- Percentage and fixed discounts use separate columns to follow R01. The API continues to use `value`.
- New ID prefix `prm` goes into the list in `src/lib/ids.ts` (R10).
- All SQL uses `?` placeholders (R04).
- Existing bookings get `discount_pence = 0`, `promo_code_id = NULL`.

## Rules

1. **Normalisation.** Codes are trimmed and upper-cased on create and on apply, so `spring10` matches `SPRING10`. Allowed characters are `A–Z`, `0–9`, 3–20 long.
2. **Discount calculation (R01).**
   - `percent`: `discountPence = applyPercent(session.price_pence, value)`. The rounding helper is not reimplemented.
   - `fixed`: `discountPence = value`.
   - In both cases `discountPence` is capped at the session price, so `pricePence` never goes below 0.
   - A 100% code gives a free booking (`pricePence = 0`).
3. **Expiry.** A code is expired when `now >= expires_at`, compared as instants.
4. **Usage.** A code is used up when `used_count >= max_uses`. A use is counted when a booking is created with the code.
5. **Atomic redemption.** The booking insert and the use count happen in one transaction. The count is claimed with
   `UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ? AND used_count < max_uses`.
   If no row changes, the code was used up by a concurrent booking, so the request is refused as used up and nothing is inserted. This prevents two parents taking the last use.
6. **Order of checks in `POST /bookings`.** Existing checks run first (session, child, age band, already booked, full). The code is validated only after those pass, so a failed booking never burns a use.
7. **One code per booking.** The body takes a single `promoCode`.
8. **Uses are not given back.** There is no cancel-booking endpoint today. If one is added, it should decide whether to release the use.
9. **Duplicate codes.** Creating a code that already exists (after normalisation) is a 409.
10. **Logging (R03).** `log.info('promo_code.created', { promoCodeId })` and `log.info('promo_code.redeemed', { promoCodeId, bookingId, discountPence })`. Only IDs and amounts are logged.

## Edge cases

- Fixed discount larger than the session price: capped, price is 0.
- Percent value 0 or above 100, fixed value 0 or negative, `maxUses` below 1: 400.
- `expiresAt` in the past on create: rejected with 400, so staff do not create dead codes by mistake.
- Code is well-formed but unknown: 404 (not the same as a validation error).
- Code supplied as an empty string: treated by `readBody` as invalid (400), not as "no code".
- Two simultaneous bookings for the last use: exactly one succeeds (rule 5).
- Booking fails after the code check (e.g. session full): nothing is counted (rule 6, transaction).

## Error responses

All new error responses use `sendProblem(res, status, title, detail?)` with `application/problem+json` (ADR-007). `src/lib/problem.ts` does not exist yet, so the implementation creates it with exactly the text in ADR-007. `sendError` is deprecated and gets no new calls.

| Case | Status | `title` | `detail` (example) |
|---|---|---|---|
| Invalid body / values | 400 | `Invalid request body` | `value must be between 1 and 100 for a percent code` |
| Duplicate code on create | 409 | `Promo code already exists` | `SPRING10 already exists` |
| Unknown code on booking | 404 | `Promo code not found` | `No promo code SPRING10` |
| Expired code | 409 | `Promo code expired` | `SPRING10 expired on 30/04/2027` |
| Used-up code | 409 | `Promo code used up` | `SPRING10 has been used the maximum number of times` |

- Dates in `detail` text are written with `formatUkDate()` (R02). The API fields stay ISO.
- Body shape: `{ "type": "about:blank", "title": "...", "status": 409, "detail": "..." }`.
- Because `type` is always `about:blank`, clients tell the three refusals apart by `title`.

## Tests

New `test/promo-codes.test.ts` (R06: one test file per route file; `node:test` and `node:assert/strict`; `startTestServer()` and the `api` helper; fresh in-memory DB each time). Booking behaviour with codes goes in `test/bookings.test.ts`. `npm test` must pass.

`test/promo-codes.test.ts`
- Create percent code: 201, shape, `usedCount` 0, code upper-cased.
- Create fixed code: 201.
- List returns created codes.
- Error paths: missing field (400), bad `type` (400), percent over 100 (400), `maxUses` 0 (400), past `expiresAt` (400), duplicate code (409). Error responses have content type `application/problem+json`.

`test/bookings.test.ts` (additions)
- Percent code: `pricePence`, `discountPence` and `promoCode` correct, including a half-penny rounding case.
- Fixed code applied; fixed code larger than price gives price 0.
- Lower-case code input matches.
- Booking without a code is unchanged (`discountPence` 0, `promoCode` null).
- Unknown code: 404 problem+json, no booking created.
- Expired code: 409, `detail` contains the UK-format date.
- Used-up code: 409 after `maxUses` bookings.
- Failed booking (session full, wrong age band) does not increment `usedCount`.
- Two concurrent bookings for a code with one use left: one 201, one 409.
- `GET /bookings/:id` shows the discount, and a payment for the discounted price marks it paid.

## Open questions

1. **Staff authentication.** The service has no authentication or roles today, so "staff only" cannot be enforced for `POST /promo-codes` and `GET /promo-codes`. Needs a decision (shared staff key header, or leave open until auth exists). Memory had no standard on this.
2. **Expiry as instant vs date.** The note uses an ISO instant (`expiresAt`) to avoid Europe/London day-boundary logic. If staff think in "valid until end of 30/04", we would take a date and compute the instant in `src/lib/dates.ts`.
3. **Resolved: discount storage.** Use separate `percent_off` and `amount_off_pence` columns to follow R01.
4. **Resolved: booking errors.** Convert all errors in the changed `POST /bookings` handler to problem details under ADR-007. This changes the error shape for existing clients.
