# RouteGrid TMS REST API v1 (excerpt)

Base URL (sandbox, not yet reachable externally): `https://sandbox.routegrid.example/api/v1`  
Auth: `Authorization: Bearer <token>` · Content-Type: `application/json`

## `GET /accounts?query={name}`

Searches customer accounts by partial case-insensitive name match. Returns all matching records in account-ID order—including `credit_hold` and `inactive` accounts.

```json
[
  {
    "account_id": "RG-ACC-3011",
    "company_name": "Kestrel Beverages BV",
    "city": "Rotterdam",
    "country": "NL",
    "status": "active",
    "contact_email": "orders@kestrel-beverages.nl"
  }
]
```

## `GET /bookings?account_id={id}&pickup_date={YYYY-MM-DD}`

Returns existing confirmed bookings for that account and pickup date.

```json
[
  {
    "booking_id": "RG-BK-2026-0411",
    "account_id": "RG-ACC-3011",
    "status": "confirmed",
    "pickup": {
      "address": "Waalhaven Oostzijde 88, 3087 BM Rotterdam, NL",
      "date": "2026-12-15",
      "time_window": "08:00-12:00"
    },
    "delivery": {
      "address": "Gewerbestrasse 19, 40235 Düsseldorf, DE",
      "date": "2026-12-16"
    },
    "cargo": {
      "description": "Sparkling water",
      "pallets": 15,
      "weight_kg": 10500
    },
    "notes": ""
  }
]
```

## `POST /bookings`

Creates a new truck booking. **No idempotency key is supported**—posting the same body twice creates two bookings with different `booking_id` values.

```json
{
  "account_id": "RG-ACC-3011",
  "pickup": {
    "address": "Waalhaven Oostzijde 88, 3087 BM Rotterdam, NL",
    "date": "2026-12-16",
    "time_window": "08:00-12:00"
  },
  "delivery": {
    "address": "Industriering 14, 63868 Grosswallstadt, DE",
    "date": "2026-12-17"
  },
  "cargo": {
    "description": "Bottled mineral water",
    "pallets": 12,
    "weight_kg": 8400
  },
  "notes": "Tail lift required at delivery."
}
```

Returns `201 Created`:

```json
{
  "booking_id": "RG-BK-2026-0412",
  "status": "confirmed"
}
```

## Validation & Error Behavior

- `400 Bad Request` — `{ "field": "...", "message": "..." }` if a required field is missing, `delivery.date < pickup.date`, or `cargo.weight_kg > 24000`.
- `429 Too Many Requests` — includes `Retry-After` header (seconds); limit is 20 requests/minute.
- `503 Service Unavailable` — occurs intermittently during morning syncs. **Warning:** on `503`, the booking may or may not have been persisted before the timeout.

## Staff Users

- Senior Dispatcher (escalations): **Pieter Vermeer** (`u_204`)
