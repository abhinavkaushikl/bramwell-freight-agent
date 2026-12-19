# Runbook

> What a dispatcher or operator does in each situation. The golden rule: **if the screen says "Outcome unknown", do not rebook by hand.**

| Situation | Screen shows | Do this |
|---|---|---|
| Morning start | Empty queue | Click **Run morning batch**. Work the **Needs you** tab first, then **Outcome unknown**. |
| Ready request | "Ready – approve?" | Read the summary and notes preview, then **Approve**. |
| Values from an attachment or an earlier message | "Needs your review", flagged rows | Compare with the attachment image or original email. Then **I checked the flagged values**, or **Correct a value**. |
| Missing details | "Needs customer info" + questions | Copy the questions to the customer. When they reply, enter the answers with **Correct a value**; all checks run again. |
| Escalated (credit hold, > 24 t, dangerous goods) | "With Pieter" | Dispatchers cannot approve. Pieter switches the role to Pieter and either **Release for booking** (it then returns for approval) or **Close without booking**. |
| Already booked | "Already booked" + RouteGrid ID | Nothing to do; give the customer the existing reference if they ask. |
| Not a booking | "Not a booking" | Forward to the right team (e.g. finance), then **Handled – close**. |
| RouteGrid 400 | "Rejected – nothing booked" | Read the reason, **Correct a value**, then approve again. |
| RouteGrid 503 or timeout | "Outcome unknown – don't rebook" | Wait; the system checks RouteGrid by itself. |
| Still unknown after checks | "Outcome unknown – decision needed" | Look in RouteGrid for that account and pickup date. **Found it** → enter the booking ID. **Not there** → **I checked RouteGrid – resubmit**. |
| Server stopped mid-batch | — | Restart `npm run dev`. Requests caught mid-send are rechecked automatically, never re-sent. |
| Inbox run twice | Batch reports "skipped 9" | Expected: the same emails are never processed twice. |
| Reader errors | "The email could not be read reliably" | Check the API key and model in `.env`; process by hand from the original email meanwhile. |
| Start fresh (demo only) | — | Stop the server, delete `bram_frieght_agent/.data/`, start again. **Never** do this while anything is uncertain. |

## Demo failure paths
```bash
FAKE_ROUTEGRID_SCENARIO=503_saved npm run dev
FAKE_ROUTEGRID_SCENARIO=503_lost  npm run dev
FAKE_ROUTEGRID_SCENARIO=429,201   npm run dev
```
