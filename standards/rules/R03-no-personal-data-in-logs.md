---
id: R03
title: Never log personal data
tags: [logging, privacy, gdpr, children, audit]
check: no-pii-logs
---
# R03 Never log personal data

- No `console.*` in `src/` (except inside `src/lib/log.ts`). Use `log.info(event, fields)` / `log.warn` / `log.error` from `src/lib/log.ts`.
- `event` is a dotted lower-case name: `booking.created`, `parent.contact_updated`.
- `fields` may hold IDs, counts, amounts and status codes only. Never names, emails, phone numbers, addresses, dates of birth, notes or medical info. Log `parentId`, not the email.

**Why:** UK GDPR. We look after children's data, and logs get copied to places with weaker access control.
