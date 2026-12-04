---
id: T4
title: Booking confirmation message
touches: [R01, R02, R08, ADR-007]
---
Add an endpoint that returns the text of the booking confirmation message we send to parents, e.g. "Hi Sam, Ava is booked on Mini Movers on <date> at <time>. Price: <price>. See you there!" (use the parent's and child's first names). Return it as JSON with the message and the booking id. It should 404 nicely for unknown bookings.
