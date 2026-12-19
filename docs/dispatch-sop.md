# Dispatch SOP: road freight bookings (rev. 4, 2026)

1. Match the customer to their account in RouteGrid (`accounts.csv`). Only book for accounts with status `active`. If the account is on `credit_hold` or `inactive`, do not book. Escalate to the senior dispatcher (Pieter Vermeer, `u_204`).
2. A booking needs: customer account, pickup address and date (`YYYY-MM-DD`), delivery address and date (`YYYY-MM-DD`, on or after the pickup date), cargo description, pallet count and gross weight in kilograms.
3. If any required detail is missing or unclear, do not guess and do not book. Flag the email so a dispatcher can reply to the customer with the specific questions needed.
4. One standard truck takes up to 24,000 kg gross weight. Anything heavier cannot be booked as a single standard truck. Escalate to Pieter Vermeer (`u_204`).
5. Any shipment mentioning dangerous goods, ADR, a UN hazard code or lithium batteries must not be booked automatically. Escalate to Pieter Vermeer (`u_204`).
6. Before creating a booking, check existing bookings so we do not book the same truck twice.
7. Include driver notes, handling requirements and any customer PO number in the booking's `notes` field.
