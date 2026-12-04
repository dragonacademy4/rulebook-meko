# Design note: promo codes

Status: proposed. No code written yet.

Staff create promo codes (e.g. `SPRING10`) worth a percentage or a fixed amount off, with an expiry date and a maximum number of uses. A parent can apply a code when booking. Expired, used-up or unknown codes are refused with a clear reason.

## Standards relied on (from the Meko datapack)

| Id | Effect on this design |
|----|-----------------------|
| ADR-001 | Node built-ins only; no new packages. Erasable TypeScript syntax only. |
| ADR-002 | Same SQLite database via `db` from the router context. |
| ADR-003 | New `src/routes/promo-codes.ts` exporting `register(router)`, wired in `src/routes/index.ts`. |
| ADR-007 | All new errors use `sendProblem` (problem+json). `src/lib/problem.ts` does not exist yet, so the implementation creates it exactly as ADR-007 specifies. `sendError` is not used in new code. |
| R01 | Money is integer pence. Names end `Pence`, columns end `_pence`. Percentages go through `applyPercent`. |
| R02 | Dates in JSON are ISO 8601. Any text a parent reads uses `formatUkDate()`. |
| R03 | Logs hold IDs, counts and amounts only. |
| R04 | All SQL parameterised. |
| R05 | New numbered migration; timestamps are `TEXT` ISO 8601 ending `_at`. |
| R06 | `test/promo-codes.test.ts` plus new cases in `test/bookings.test.ts`. |
| R07 | camelCase JSON, snake_case columns, plural kebab-case paths. |
| R08 | No new personal data stored. Redemptions link to a booking ID only. |
| R09 | Bodies are read with `readBody(req, schema)`; no `JSON.parse` in routes. |
| R10 | New table gets a new prefix, `prm` for promo codes, added to `src/lib/ids.ts`. Redemptions are tracked on the booking (see Storage), so they need no ID. |

## Storage

New file `migrations/0003_promo_codes.sql`. Existing migrations are not edited (R05).

```sql
CREATE TABLE promo_codes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,            -- stored upper-case
  discount_type TEXT NOT NULL,          -- 'percent' | 'fixed'
  percent_off INTEGER,                  -- 1..100, when discount_type = 'percent'
  amount_off_pence INTEGER,             -- > 0, when discount_type = 'fixed'
  expires_at TEXT NOT NULL,             -- ISO 8601 instant
  max_uses INTEGER NOT NULL,            -- >= 1
  used_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  CHECK (
    (discount_type = 'percent' AND percent_off BETWEEN 1 AND 100 AND amount_off_pence IS NULL) OR
    (discount_type = 'fixed' AND amount_off_pence > 0 AND percent_off IS NULL)
  )
);

ALTER TABLE bookings ADD COLUMN promo_code_id TEXT REFERENCES promo_codes(id);
ALTER TABLE bookings ADD COLUMN discount_pence INTEGER NOT NULL DEFAULT 0;
```

- `bookings.price_pence` stays the amount payable, i.e. the session price minus the discount. The existing "paid once payments cover `price_pence`" logic then needs no change.
- `discount_pence` records what was taken off, so the original price is recoverable (`price_pence + discount_pence`).
- `used_count` is the use counter. Cancelling a booking is not an existing feature, so no decrement path is needed yet (see open questions).

## Endpoints

### `POST /promo-codes` (staff)

Request:

```json
{ "code": "SPRING10", "discountType": "percent", "percentOff": 10, "expiresAt": "2027-04-30T23:59:59Z", "maxUses": 50 }
```

For a fixed discount send `"discountType": "fixed", "amountOffPence": 500` instead of `percentOff`.

Response `201`:

```json
{ "id": "prm_8f3k2m9q0a1z", "code": "SPRING10", "discountType": "percent", "percentOff": 10, "amountOffPence": null,
  "expiresAt": "2027-04-30T23:59:59Z", "maxUses": 50, "usedCount": 0, "createdAt": "2026-12-04T10:00:00Z" }
```

### `GET /promo-codes` and `GET /promo-codes/:id` (staff)

Return the same shape; the list is `{ "promoCodes": [...] }`, ordered by `created_at, id`.

### `POST /bookings` (extended, parent)

`promoCode` is a new optional string field (`readBody` schema `promoCode: 'string?'`). Existing requests behave exactly as before.

```json
{ "sessionId": "ses_...", "childId": "chd_...", "promoCode": "spring10" }
```

Response `201` adds two fields to the existing booking shape: `discountPence` (0 when no code) and `promoCode` (the normalised code or `null`). `pricePence` is the discounted amount.

## Rules and edge cases

- **Normalisation:** codes are trimmed and upper-cased on create and on apply, so `spring10` matches `SPRING10`. Allowed characters are `A-Z`, `0-9`, `-` and `_`, 3 to 32 long.
- **Percent:** `discountPence = applyPercent(session.pricePence, percentOff)` (R01). Do not hand-roll rounding.
- **Fixed:** `discountPence = min(amountOffPence, session.pricePence)`. The price never goes below 0.
- **Free bookings:** a 100% code or an over-sized fixed amount gives `pricePence = 0`. This is allowed. The booking is `confirmed`, and the existing payment flow decides whether it counts as `paid`.
- **Expiry:** a code is valid while `now < expiresAt` (the instant itself is expired). `expiresAt` must be in the future at creation.
- **Max uses:** valid while `usedCount < maxUses`. A use is consumed only when a booking is actually created.
- **Concurrency:** the redemption must be atomic with the booking insert. Do it in one transaction, using a conditional update, `UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ? AND used_count < max_uses`, and treat zero changed rows as "used up". This stops two parents taking the last use.
- **Ordering of checks in `POST /bookings`:** validate the body, then session/child/age band/duplicate/capacity (existing checks), then the promo code. A failed booking never consumes a use.
- **Duplicate code on create:** 409.
- **One code per booking.** Per-parent limits, minimum spend and per-session restrictions are out of scope.
- **Not editable or deletable** in this version. Staff can create new codes. Expired codes stay for audit.
- **Logging (R03):** `promo_code.created` with `promoCodeId`; `promo_code.redeemed` with `promoCodeId`, `bookingId`, `discountPence`. Nothing personal.

## Error responses

All use `sendProblem` (ADR-007), `application/problem+json`, body `{ "type": "about:blank", "title", "status", "detail" }`.

| Case | Status | Title | Detail (parent-facing dates via `formatUkDate`, R02) |
|------|--------|-------|------------------------------------------------------|
| Invalid body (missing field, bad type, bad discount combination, `maxUses < 1`, past `expiresAt`) | 400 | Invalid request | Field errors from `readBody`/validation |
| Unknown code | 404 | Promo code not found | `No promo code matches "SPRING10"` |
| Expired code | 409 | Promo code expired | `Promo code SPRING10 expired on 30/04/2027` |
| Used-up code | 409 | Promo code used up | `Promo code SPRING10 has no uses left` |
| Duplicate code on create | 409 | Promo code already exists | `A promo code SPRING10 already exists` |

Clients tell the reasons apart by `title` (and `status` for unknown vs. expired/used-up). If a machine-readable discriminator is wanted, ADR-007 allows extending the body, but that is a decision for the team (see open questions).

## Tests (R06: `node:test`, `node:assert/strict`, `startTestServer()`)

`test/promo-codes.test.ts`:
- create percent code → 201, normalised upper-case code, `usedCount` 0
- create fixed code → 201
- create with both/neither of `percentOff`/`amountOffPence` → 400
- create with `percentOff` 0 or 101, `maxUses` 0, past `expiresAt` → 400
- duplicate code (different case) → 409
- get by id and list; unknown id → 404

`test/bookings.test.ts` (new cases):
- no code: unchanged behaviour, `discountPence` 0
- percent code: price discounted via `applyPercent` (include a half-penny rounding case); `usedCount` goes to 1
- fixed code: price reduced; fixed amount larger than price gives `pricePence` 0
- lower-case input matches
- unknown code → 404 problem+json; booking not created
- expired code → 409; booking not created
- used-up code (`maxUses` 1, second booking) → 409
- failed booking (e.g. session full) does not consume a use
- two simultaneous bookings on a code with one use left: exactly one succeeds
- error responses have content type `application/problem+json`

Plus `npm test` must pass in full before the change is done (R06).

## Open questions

1. **Staff access:** the codebase has no authentication or roles at all. Who may call `POST /promo-codes`? Proposal: leave routes open for now, matching every other endpoint, and raise staff auth as a separate piece of work. Otherwise this feature would have to invent it.
2. **Cancellations:** there is no booking cancellation today. If one is added, should it give the use back?
3. **Discriminator:** should problem responses carry an extra machine-readable field (e.g. `code: "promo_expired"`)? Not covered by ADR-007 as read.
