---
id: T5
title: Occupancy and revenue report
touches: [R01, R02, R04, R06, R07, ADR-007]
---
Add a report endpoint for the club manager: for every session between two dates (query params), show the session title, date, capacity, number booked, occupancy percentage and revenue taken so far (payments). Validate the dates and return a helpful error if they're missing or the wrong way round.
