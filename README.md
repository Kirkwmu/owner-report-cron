# owner-report-cron

Replaces the Cowork `monthly-owner-report` scheduled task with a Railway-hosted Node.js cron service. **Token cost during execution: 0.** Eliminates browser automation, AppFolio session/MFA risk, and Cowork dispatcher delays.

## Architecture (v2 — General Ledger + Owner Directory)

```
AppFolio (scheduled email reports)
        │  9am ET on 7th & 23rd
        ▼
Gmail (donotreply@appfolio.com → kirk@prosperityindustries.net)
   ├── General Ledger CSV    (every cycle — provides per-property transactions)
   ├── Owner Directory CSV   (monthly — provides owner name/email/property mapping)
   └── Open Work Orders CSV  (optional — adds per-property WO status)
        │
        ▼
Railway cron (this service) — 10am ET on 7th & 23rd
        │  Gmail API: search + fetch latest of each
        │  Parse CSVs → join GL by property to owner from Directory
        │  Group: per owner → per property → transactions/WOs/notables
        │  Render branded HTML (Prosperity REIS template)
        │  Gmail API: drafts.create per owner
        ▼
Drafts staged in Kirk's Gmail for review/send
        │
        ▼
Summary email to Kirk
```

## Why this design

- **Single source of owner identity:** Owner Directory CSV. No more separate Compendium maintenance.
- **Single source of financial data:** General Ledger CSV. Per-property transactions, joined to owners via the Directory.
- **Owners hate the AppFolio Owner Statement format,** so we render our own branded HTML grouped by property under each owner.
- **Token cost: 0** — pure Node.js, no LLM calls during runtime.
- **Cron reliability:** Railway. None of the Cowork dispatcher delays.

## Setup

### 1. AppFolio scheduled email reports (one-time, ~15 min)

In AppFolio:

1. **General Ledger** — go to Reports → General Ledger → set filters:
   - Properties: All
   - Date range: **Current Month** (relative — auto-shifts each cycle)
   - Click **Save Report** with name `owner-cron GL`
   - Then Reports → Scheduled Reports → New Scheduled Report:
     - Saved Report: `owner-cron GL`
     - Format: **CSV**
     - Recipients: `kirk@prosperityindustries.net`
     - Frequency: **Monthly**, Start Date `5/7/2026` (covers post-23rd cycle)
   - Repeat with another schedule, Start Date `5/23/2026` (covers post-7th cycle)

2. **Owner Directory** — Reports → Owner Directory:
   - Save as `owner-cron Directory`
   - Schedule: Monthly, Start Date `5/1/2026` (less frequent — owner data rarely changes)
   - Format: **CSV**
   - Recipients: `kirk@prosperityindustries.net`

3. **Open Work Orders** (optional) — Reports → Open Work Orders:
   - Save as `owner-cron WOs`
   - Schedule: Monthly on 5/7 + 5/23
   - Format: **CSV**

Once configured, all reports fire from AppFolio's servers automatically — no further AppFolio session needed.

### 2. Google OAuth — one-time refresh-token capture

See `scripts/get-refresh-token.js` and the parent project's setup notes. Required scopes:

```
https://www.googleapis.com/auth/gmail.readonly
https://www.googleapis.com/auth/gmail.compose
https://www.googleapis.com/auth/gmail.send
```

### 3. Railway environment variables

| Variable | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | from Google Cloud OAuth client |
| `GOOGLE_CLIENT_SECRET` | same |
| `GOOGLE_REFRESH_TOKEN` | from `get-refresh-token.js` |
| `GMAIL_USER` | `kirk@prosperityindustries.net` |
| `API_KEY` | long random string for `/trigger` auth |
| `NOTIFY_EMAIL` | `kirk@prosperityindustries.net` |
| `TZ` | `America/New_York` |
| `CRON_SCHEDULE` | `0 10 7,23 * *` (default) |
| `APPFOLIO_REPORT_FROM` | `donotreply@appfolio.com` |
| `APPFOLIO_GL_SUBJECT` | `General Ledger` |
| `APPFOLIO_OWNER_DIRECTORY_SUBJECT` | `Owner Directory` |
| `APPFOLIO_OPEN_WO_SUBJECT` | `Open Work Orders` |

If your AppFolio scheduled report names differ, update the matching `_SUBJECT` env var.

## Manual trigger (e.g., 4/1–4/15 backfill)

```bash
curl -X POST https://owner-report-cron-production.up.railway.app/trigger \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"period": {"start": "2026-04-01", "end": "2026-04-15", "payoutDate": "2026-04-23"}}'
```

Or auto-resolve from today's date:

```bash
curl -X POST https://owner-report-cron-production.up.railway.app/trigger -H "x-api-key: $API_KEY"
```

## File map

```
server.js                    Express + node-cron entrypoint
railway.json                 Railway build/deploy config
package.json                 Node dependencies
.env.example                 Env var template
lib/
  orchestrator.js            End-to-end flow (v2 — GL + Directory join)
  period-resolver.js         7th/23rd → reporting window logic
  gmail-client.js            OAuth + search + drafts.create + send
  report-fetcher.js          Find + download AppFolio scheduled-report emails (3)
  gl-parser.js               General Ledger CSV → per-property transactions
  owner-directory-parser.js  Owner Directory CSV → property→owner map
  csv-parser.js              Legacy parsers (Owner Statement, Open WOs)
  report-template.js         Branded HTML template (Prosperity REIS, per-property layout)
  logger.js                  Structured stdout logger for Railway
scripts/
  get-refresh-token.js       One-time OAuth flow → prints refresh token
  trigger-local.js           Run a cycle locally without going through HTTP
test-v2.mjs                  Synthetic-data integration test for v2 architecture
```

## Troubleshooting

**"No 'Owner Directory' email found within 35 days"** — the AppFolio scheduled report didn't fire or wasn't configured. Check AppFolio Scheduled Reports panel.

**"No 'General Ledger' email found within 4 days"** — same root cause for the GL report.

**"GL property not found in Owner Directory"** — a property appeared in the GL but isn't mapped to any owner in the Directory. Either the Directory is stale (re-run it) OR the property names don't match between the two reports (e.g., GL says `1234 Main St` but Directory says `1234 Main Street`). The matcher does substring fallback but exact match is preferred.

**Gmail 401 / token expired** — refresh token revoked. Re-run `scripts/get-refresh-token.js` and update Railway env var.

**Schema drift (CSV columns moved)** — the `pick()` helpers in `gl-parser.js` and `owner-directory-parser.js` accept multiple candidate header names. Add new candidates as needed.
