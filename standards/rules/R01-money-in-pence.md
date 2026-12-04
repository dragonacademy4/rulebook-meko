---
id: R01
title: Money is integer pence
tags: [money, pricing, refunds, discounts, database]
check: money-pence
---
# R01 Money is integer pence

All money is stored, computed and returned as **integer pence** (GBP). Never use floats or pounds.

- TypeScript names holding money end in `Pence`: `pricePence`, `refundPence`, `totalPence`, `discountPence`.
- SQL columns holding money end in `_pence` and are `INTEGER`.
- Percentages go through `applyPercent(pence, percent)` from `src/lib/money.ts`. It rounds half up to a whole penny. Do not write your own rounding.
- Never call `toFixed`, `parseFloat` or divide by 100 on money in `src/`. Formatting for people uses `formatPounds(pence)` from `src/lib/money.ts` (gives `£12.50`).

**Why:** floats lose pennies (0.1 + 0.2) and refunds stop adding up. Our payment provider takes pence.
