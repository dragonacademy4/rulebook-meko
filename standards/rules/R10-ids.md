---
id: R10
title: IDs are prefixed and come from newId
tags: [ids, database, routes]
check: ids
---
# R10 IDs come from newId()

- New records get IDs from `newId(prefix)` in `src/lib/ids.ts`: `newId('bkg')` gives `bkg_8f3k2...`.
- Prefixes are three letters and unique per table: `ses` sessions, `par` parents, `chd` children, `bkg` bookings, `pay` payments. Pick a new three-letter prefix for a new table and add it to the list in `src/lib/ids.ts`.
- Never call `Math.random()`, `crypto.randomUUID()` or use autoincrement integers for IDs outside `src/lib/ids.ts`.

**Why:** a prefixed ID in a support email tells you at once what it is.
