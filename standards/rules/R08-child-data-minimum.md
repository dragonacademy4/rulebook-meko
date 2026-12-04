---
id: R08
title: Store the minimum about children
tags: [children, privacy, gdpr, schema, data]
check: child-data
---
# R08 Store the minimum about children

- For a child we store **first name** and **age band** (`2-4`, `5-7`, `8-10`, `11-13`) only. No surname, last name, full name, date of birth, school or photo.
- Parent contact details (email, phone) are never returned by endpoints that list sessions, bookings or attendance. Only `GET /parents/:id` returns them.
- Medical or allergy notes are out of scope for this service. Do not add fields for them.

**Why:** data minimisation (UK GDPR Article 5). The club works with children aged 2 to 13.
