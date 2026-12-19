# Kickoff, Bramwell Freight, 11 Dec 2026

Present: Hannah Lind (Head of Dispatch), Tom Novak (IT), us.

**Hannah:** Every morning between 07:00 and 09:30 our inbox fills up with booking emails. Dispatchers copy addresses, dates and weights into RouteGrid by hand. When it gets busy, people miss a driver note or enter the same job twice.

**Hannah:** My dispatchers are not developers. If the software books the wrong truck, or says it succeeded when nothing was booked, we are the ones calling an angry customer and paying for a wasted truck. My team will not trust a black box. They need to see what the agent checked, what failed and why it stopped.

**Hannah:** Anything hazardous, anything heavier than one standard truck, or any customer on credit hold goes straight to Pieter Vermeer, our senior dispatcher. Never book those automatically.

**Tom:** RouteGrid is an old system. Two warnings up front:
1. `POST /bookings` has no idempotency key. If you send the same booking twice, RouteGrid creates two trucks.
2. During our morning sync window, RouteGrid sometimes returns `503`. Sometimes the booking was already saved before the timeout, and sometimes it wasn't. It also rate-limits (`429`) if you send too many requests at once.

**Tom:** Our sandbox is not open to outside networks yet. For this first build, we exported `accounts.csv`, `existing-bookings.json` and the API doc in `docs/routegrid-api.md`. Build against that contract so we can plug in the real sandbox later.

**Open:** Hannah has not decided whether clean bookings should go straight into RouteGrid or wait for a dispatcher to approve them first.
