---
id: R02
title: Dates are ISO in the API and UK format for people
tags: [dates, time, messages, formatting]
check: uk-dates
---
# R02 Dates: ISO in the API, UK format for people

- JSON fields carry dates as ISO 8601 strings: `2026-12-04` for dates, `2026-12-04T16:30:00Z` for instants.
- Anything a parent reads (messages, emails, text in responses) uses `formatUkDate()` (gives `04/12/2026`) and `formatUkTime()` (gives `16:30`) from `src/lib/dates.ts`. The club is in the UK and runs on Europe/London time.
- Do not call `toLocaleDateString`, `toLocaleTimeString`, `toLocaleString` or `Intl.DateTimeFormat` outside `src/lib/dates.ts`. Do not add moment, dayjs or date-fns.

**Why:** a server in the US once told parents a session was on 12/04 instead of 04/12.
