# Design note: promo codes

Status: proposed. No code written yet.

Staff create promo codes (e.g. `SPRING10`) giving a percentage or fixed amount off, with an expiry and a maximum number of uses. A parent applies a code when booking. Expired, used-up and unknown codes are refused with a clear reason.

## Standards relied on (from the Meko datapack)

| Id | How it shapes this design |
|---|---|
| R01 Money is integer pence | `amountOffPence`, `discountPence`, `_pence` columns. Percentages go through `applyPercent`; no custom rounding. |
| R02 Dates ISO in the API, UK format for people | `expiresAt` is an ISO instant in JSON. Error text shows the expiry via `formatUkDate()`. |
| R03 Never log personal data | Log `promoCodeId`, `bookingId`, `discountPence` only. |
| R04 SQL parameterised | All queries use `?` placeholders. |
| R05 Migrations only | New file `migrations/0003_promo_codes.sql`. Existing migrations are untouched. |
| R06 Route file has a test file | `src/routes/promo-codes.ts` gets `test/promo-codes.test.ts`. Happy path plus error paths. |
| R07 Naming | camelCase JSON, snake_case columns, kebab-case file and path (`/promo-codes`). |
| R09 Bodies via `readBody` | Both request bodies use `readBody` with a schema. |
| ADR-001 Node built-ins only | No new dependencies. |
| ADR-002 One SQLite DB via `src/db.ts` | Routes use `ctx.db`. |
| ADR-003 Route modules | New module exports `register(router)`, added to `src/routes/index.ts`. |
| ADR-007 problem+json via `sendProblem` | All new error responses use `sendProblem`. `sendError` is deprecated. |

## Storage: `migrations/0003_promo_codes.sql`

```sql
CREATE TABLE promo_codes (
  id TEXT PRIMARY KEY,                 -- newId('prm'), add 'prm' to src/lib/ids.ts
  code TEXT NOT NULL UNIQUE,           -- stored upper-case
  percent_off INTEGER,                 -- 1..100, set when type is percent
  amount_off_pence INTEGER,            -- > 0, set when type is fixed
  expires_at TEXT NOT NULL,            -- ISO instant
  max_uses INTEGER NOT NULL,           -- >= 1
  created_at TEXT NOT NULL,
  CHECK ((percent_off IS NOT NULL) != (amount_off_pence IS NOT NULL))
);

ALTER TABLE bookings ADD COLUMN promo_code_id TEXT REFERENCES promo_codes(id);
ALTER TABLE bookings ADD COLUMN discount_pence INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_bookings_promo_code_id ON bookings(promo_code_id);
```

- Uses are **derived**: `COUNT(*) FROM bookings WHERE promo_code_id = ?`. There is no counter to drift.
- `bookings.price_pence` stays the amount the parent owes (after discount). The existing payment logic ("paid once payments cover `price_pence`") keeps working unchanged. `discount_pence` records what was taken off, so the original price is `price_pence + discount_pence`.

## Endpoints

### `POST /promo-codes` (staff)

Request (`readBody` schema: `code: string, percentOff: int?, amountOffPence: int?, expiresAt: string, maxUses: int`). Exactly one of `percentOff` / `amountOffPence` must be given.

```json
{ "code": "SPRING10", "percentOff": 10, "expiresAt": "2027-03-31T23:59:59Z", "maxUses": 50 }
```

Response `201`:

```json
{ "id": "prm_…", "code": "SPRING10", "percentOff": 10, "amountOffPence": null,
  "expiresAt": "2027-03-31T23:59:59Z", "maxUses": 50, "usesCount": 0, "createdAt": "…" }
```

Validation (400): `code` is 3–32 chars of `A-Z 0-9 - _` after trim and upper-casing; `percentOff` in 1–100; `amountOffPence` ≥ 1; `maxUses` ≥ 1; `expiresAt` passes `isIsoInstant` and is in the future. Duplicate code (case-insensitive): 409.

### `GET /promo-codes` (staff)

`200 { "promoCodes": [ …same shape as above, with usesCount… ] }`, ordered by `created_at, id`.

### `POST /bookings` (parent), extended

Adds an optional `promoCode: string?` to the existing body. Without it, behaviour is unchanged. Response `201` gains three fields:

```json
{ "id": "bkg_…", "sessionId": "…", "childId": "…", "status": "confirmed",
  "pricePence": 1125, "discountPence": 125, "promoCode": "SPRING10", "createdAt": "…" }
```

`promoCode` is `null` and `discountPence` is `0` when no code was used. `GET /bookings/:id` and `GET /parents/:id/bookings` return the same new fields (they share `toBooking`).

## Rules and edge cases

- **Lookup** is case-insensitive and trimmed (`spring10 ` matches `SPRING10`).
- **Order of checks** in `POST /bookings`: existing checks first (session, child, age band, already booked, capacity), then the promo checks. A refused code never creates a booking and never consumes a use.
- **Expired**: `now >= expiresAt`.
- **Used up**: `uses >= maxUses`. Uses are counted at booking creation, so the last use is claimed atomically. The check and the insert run synchronously in one handler with no `await` between them, and wrap in a transaction as well.
- **Discount**: percent is `applyPercent(price, percentOff)`. Fixed is `amountOffPence`. Either way `discountPence = min(discount, price)`, so the price never goes below 0.
- **Free result**: if `pricePence` becomes 0, the booking is created with status `paid`, since no payment can cover it (payments must be > 0).
- **One code per booking**, no stacking. Codes apply to any session and any parent.
- A booking keeps its discount if the code later expires. Codes cannot be edited or deleted in this version.
- Staff-side creation does not need the code to be unused or unexpired to be *listed*; only application checks that.

## Error responses (ADR-007)

`application/problem+json` via `sendProblem(res, status, title, detail?)`. This needs `src/lib/problem.ts`, which does not exist yet. It will be created exactly as ADR-007 specifies.

| Case | Status | `title` | `detail` |
|---|---|---|---|
| Unknown code | 404 | Promo code not found | `No promo code matches "XYZ".` |
| Expired | 409 | Promo code has expired | `SPRING10 expired on 31/03/2026.` (`formatUkDate`) |
| Used up | 409 | Promo code has been used up | `SPRING10 has already been used 50 times.` |
| Bad body / fields | 400 | Invalid request body | the validation messages |
| Duplicate code on create | 409 | Promo code already exists | `SPRING10 is already in use.` |

The title is the machine-readable reason. ADR-007 fixes the body shape, so I'm not adding extension members.

## Tests: `test/promo-codes.test.ts` (R06)

Uses `node:test`, `node:assert/strict` and `startTestServer()`.

- Create a percent code and a fixed code (201, shape correct); list returns both with `usesCount`.
- Create errors: both or neither of `percentOff`/`amountOffPence`, `percentOff` 0 or 101, past `expiresAt`, `maxUses` 0, duplicate code in different case (409).
- Booking with a percent code: `pricePence`, `discountPence` and `promoCode` are correct, including a rounding case (e.g. 1050 at 15% → discount 158 via `applyPercent`).
- Booking with a fixed code. A fixed amount larger than the price gives price 0 and status `paid`.
- Lower-case and padded code input is accepted.
- Unknown (404), expired (409) and used-up (409) codes: correct title and detail, and **no booking row created**.
- Used-up boundary: with `maxUses: 1`, the first booking succeeds and the second is refused. `usesCount` is 1 in the list.
- Booking without `promoCode` is unchanged (`discountPence` 0, `promoCode` null).
- `GET /bookings/:id` returns the discount fields.
- Add a small `lib.test.ts` case if any shared helper is introduced. Run the full `npm test` before calling it done.

## Open questions

1. **Staff access.** The datapack has no auth standard and the API has no auth today (`POST /sessions` is open too). I've assumed `POST` and `GET /promo-codes` ship open, like `/sessions`, and that auth is a separate piece of work. Without it, anyone can mint codes. Is that acceptable, or do we need an auth decision first?
2. **Existing errors in `POST /bookings`.** ADR-007 allows converting old `sendError` calls when the handler is being changed. I propose leaving them alone, so only the new promo errors use problem+json. That leaves two error shapes in one handler. Do you want them converted, which would also mean updating the existing booking tests?
3. **Expiry granularity.** I used a full instant for `expiresAt`. If staff think in "valid until end of 31 March (UK time)", say so and I'll take a date and store the end of that day in Europe/London.
