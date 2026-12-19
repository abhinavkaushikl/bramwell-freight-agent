# Bramwell Freight

Bramwell Freight moves goods by truck across Europe. Customers email the dispatch desk when they need a truck. Dispatchers check each email against Bramwell's rules and enter valid bookings into RouteGrid, their transport management system.

This folder has the files Bramwell's team sent for building the first version of an AI booking agent and dispatcher screen. There is no starter code. You choose the tools, structure and design.

## How it fits together

```text
customer sends an email                          data/inbox/
  -> booking agent reads the email
  -> checks accounts, existing bookings and SOP  data/accounts.csv, data/existing-bookings.json, docs/dispatch-sop.md
  -> books in RouteGrid or flags for dispatch    docs/routegrid-api.md
```

The inbox in `data/inbox/` was exported on **Monday, 14 December 2026** (`2026-12-14`).

## Words you'll meet

| Word | What it means here |
|---|---|
| Shipper | The customer paying Bramwell Freight to move goods by truck |
| Dispatcher | A person on Bramwell's ops desk who checks and books trucks (not a developer) |
| TMS | Transport management system. Here, RouteGrid, where confirmed bookings live |
| Credit hold | An account status meaning finance has paused new bookings until overdue bills are paid |
| ADR / UN number | European rules and hazard codes (such as `UN 3481`) for dangerous goods like lithium batteries |
| Tail lift | A lift at the back of a truck used when a delivery site has no loading dock |
| Tarpaulin trailer | A covered trailer used for cargo that must stay dry |

## Files

| File | What it is |
|---|---|
| `docs/kickoff-notes.md` | Notes from the first meeting with Hannah Lind (Head of Dispatch) and Tom Novak (IT) |
| `docs/dispatch-sop.md` | Bramwell's dispatch rules, as their team wrote them |
| `docs/routegrid-api.md` | REST API documentation for RouteGrid, including limits and errors |
| `data/accounts.csv` | Customer accounts exported from RouteGrid, with account status |
| `data/existing-bookings.json` | Bookings already confirmed in RouteGrid on Monday morning |
| `data/inbox/email-*.txt` | Nine emails from Monday morning (`2026-12-14`) |
| `data/inbox/attachments/` | Attachment files referenced by emails in the inbox |

## API keys

Use your own LLM API key (any provider, or a local model), or open our temporary Anthropic API key here: [link removed]. Please use the provided key only inside the booking agent you build, not for your coding tool.

Keep any LLM API keys in `.env`. It is already listed in `.gitignore`, so your keys will not be committed when you hand in your work.
