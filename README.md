# owner-report-cron

Replaces the Cowork `monthly-owner-report` scheduled task with a Railway-hosted Node.js cron service. **Token cost during execution: 0.** Eliminates browser automation, AppFolio session/MFA risk, and Cowork dispatcher delays.

## Architecture

```
AppFolio (scheduled email reports)
        │  9am ET on 7th & 23rd
        ▼
Gmail (donotreply@appfolio.com → kirk@prosperityindustries.net)
        │
        ▼
Railway cron (this service) — 10am ET on 7th & 23rd
        │  Gmail API: search + fetch attachment
        │  Parse CSV → per-owner data
        │  Render branded HTML (Prosperity REIS template)
        │  Gmail API: drafts.create per owner
        ▼
Drafts staged in Kirk's Gmail for review/send
        │
        ▼
Summary email to Kirk
```

## Setup

### 1. AppFolio scheduled email reports (one-time, ~30 min)

In AppFolio:

1. Reports → Owner Statement (Enhanced)
   - Set filter: All active owners, full reporting period (the service computes the period from email receive date)
   - Click **Schedule** → Email delivery → CSV format
   - Recipient: `kirk@prosperityindustries.net`
   - Frequency: Monthly on the **7th and 23rd at 9:00 AM ET**
   - Subject: leave default (`Owner Statement (Enhanced)`)
2. Reports → Open Work Orders
   - Same recipient + schedule
   - CSV format
   - Subject: leave default (`Open Work Orders`)

Once a few cycles have come through, verify by searching `from:donotreply@appfolio.com subject:"Owner Statement"` in Gmail.

### 2. Google OAuth — get a refresh token (one-time)

You need a refresh token so Railway can call the Gmail API as Kirk without re-consenting.

1. Go to https://console.cloud.google.com/apis/credentials
2. Create OAuth 2.0 Client ID → **Desktop app** → name it "owner-report-cron"
3. Copy the Client ID + Client Secret
4. Add `http://localhost:53682/oauth-callback` to Authorized redirect URIs (under the credential's edit screen)
5. Enable the Gmail API for the project (APIs & Services → Library → Gmail API → Enable)
6. On your laptop (not Railway):

   ```bash
   npm install
   GOOGLE_CLIENT_ID="..." GOOGLE_CLIENT_SECRET="..." node scripts/get-refresh-token.js
   ```

   Open the URL it prints, log in as `kirk@prosperityindustries.net`, approve. The refresh token will print to the terminal.

### 3. Railway deployment

Either path works — pick one:

**Path A — GitHub auto-deploy (recommended, matches tax-capture-server pattern):**

1. Push this directory to a new repo: `Kirkwmu/owner-report-cron`
2. Railway → New service → Deploy from GitHub repo → pick `owner-report-cron`
3. Add it to the existing **illustrious-nurturing** project so it inherits the static outbound IP (162.220.232.99)
4. Set env vars (see below)
5. Deploy. Service will start, hit `/health` to verify.

**Path B — Railway CLI:**

```bash
railway init owner-report-cron
railway up
railway domain
```

### 4. Railway environment variables

| Variable | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | from step 2 |
| `GOOGLE_CLIENT_SECRET` | from step 2 |
| `GOOGLE_REFRESH_TOKEN` | from step 2 (output of `get-refresh-token.js`) |
| `GMAIL_USER` | `kirk@prosperityindustries.net` |
| `API_KEY` | generate a long random string (`openssl rand -hex 32`) |
| `NOTIFY_EMAIL` | `kirk@prosperityindustries.net` |
| `TZ` | `America/New_York` |
| `CRON_SCHEDULE` | `0 10 7,23 * *` (default — fires at 10am ET on 7th and 23rd) |
| `APPFOLIO_REPORT_FROM` | `donotreply@appfolio.com` (default) |
| `APPFOLIO_OWNER_STATEMENT_SUBJECT` | `Owner Statement (Enhanced)` (default) |
| `APPFOLIO_OPEN_WO_SUBJECT` | `Open Work Orders` (default) |

## Manual trigger (e.g., 4/1–4/15 backfill)

Once deployed, fire a one-off run for any period:

```bash
curl -X POST https://owner-report-cron-production.up.railway.app/trigger \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"period": {"start": "2026-04-01", "end": "2026-04-15", "payoutDate": "2026-04-23"}}'
```

Or auto-resolve from today's date:

```bash
curl -X POST https://owner-report-cron-production.up.railway.app/trigger \
  -H "x-api-key: $API_KEY"
```

Returns 202 immediately. Watch Railway logs or wait for the summary email.

## After deployment — disable the Cowork task

Once a Railway cycle has run successfully, archive the Cowork `monthly-owner-report` task to prevent duplicate drafts:

1. In Cowork: scheduled-tasks panel → `monthly-owner-report` → toggle Enabled off
2. Update the description to `[ARCHIVED-MIGRATED-TO-RAILWAY] Replaced by owner-report-cron service. See https://github.com/Kirkwmu/owner-report-cron`

## Token & cost comparison

| | Cowork browser run | Railway cron |
|---|---|---|
| Claude tokens per cycle | ~500K–2M | 0 |
| Tokens per year (24 cycles) | ~12M–48M | 0 |
| Wall time per cycle | 30–90 min | 10–30 sec |
| Failure modes | session, MFA, dispatcher | only Gmail API outage or schema drift |
| Incremental $ | (token cost) | $0 (Pro plan covers it) |

## Troubleshooting

**"No Owner Statement (Enhanced) email found"** — AppFolio scheduled report didn't fire or didn't send. Check AppFolio scheduled reports panel + Gmail filter rules.

**"Owner has no email on file"** — Owner record in AppFolio is missing the email field. Listed in summary as skipped. Update in AppFolio and re-trigger.

**Gmail 401 / token expired** — refresh token revoked. Re-run `scripts/get-refresh-token.js` and update Railway env var.

**Schema drift (CSV columns moved)** — `lib/csv-parser.js` `pick()` calls handle most rename cases; add new candidate column names there.

## File map

```
server.js              Express + node-cron entrypoint
railway.json           Railway build/deploy config
package.json           Node dependencies
.env.example           Env var template
lib/
  orchestrator.js      End-to-end run flow
  period-resolver.js   7th/23rd → reporting window logic
  gmail-client.js      OAuth + search + drafts.create + send
  report-fetcher.js    Find + download AppFolio scheduled-report emails
  csv-parser.js        Owner Statement + Open WO CSV parsers
  report-template.js   Branded HTML template (Prosperity REIS)
  logger.js            Structured stdout logger for Railway
scripts/
  get-refresh-token.js One-time OAuth flow → prints refresh token
  trigger-local.js     Run a cycle locally without going through HTTP
```
