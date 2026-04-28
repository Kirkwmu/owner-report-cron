// Orchestrator — wires everything together. One run = one report cycle.
//
// Flow (v2 — General Ledger + Owner Directory architecture):
//   1. Resolve reporting period from today's date (or accept override)
//   2. Pull from Gmail:
//        - Owner Directory CSV (most recent within ~35 days)
//        - General Ledger CSV  (from current cycle's email)
//        - Open Work Orders CSV (optional, when configured)
//   3. Parse each CSV into structured data
//   4. Join: per owner, gather all properties → for each property, collect
//      its GL transactions (filtered to the cycle window) and any open WOs
//   5. Render branded HTML per owner, create Gmail draft
//   6. Email Kirk a summary
//
// Failure handling: any single owner failure is logged + counted but doesn't kill the run.

import { resolvePeriod, isOnCycle } from './period-resolver.js';
import { fetchReportBundle } from './report-fetcher.js';
import { parseGeneralLedger } from './gl-parser.js';
import { parseOwnerDirectory, findOwnerForProperty } from './owner-directory-parser.js';
import { parseOpenWorkOrders } from './csv-parser.js'; // legacy parser still useful for WOs
import { renderOwnerReport } from './report-template.js';
import { createDraft, sendNotification } from './gmail-client.js';
import { logger } from './logger.js';

export async function runReportCycle({ period: periodOverride, source = 'cron' } = {}) {
  const startedAt = Date.now();
  const today = new Date();
  const period = periodOverride
    ? buildPeriodFromOverride(periodOverride)
    : resolvePeriod(today);

  logger.info({ msg: 'run start', source, period, onCycle: isOnCycle(today) });

  const summary = {
    source,
    period,
    startedAt: new Date(startedAt).toISOString(),
    ownersProcessed: 0,
    draftsCreated: 0,
    skipped: [],
    errors: []
  };

  // ─── 1. Fetch the three reports from Gmail ───────────────────────────────
  let bundle;
  try {
    bundle = await fetchReportBundle({ withinDays: 4, directoryWithinDays: 35 });
  } catch (err) {
    logger.error({ msg: 'fetch failed', err: err.message });
    await notifyFailure({ summary, error: 'Gmail fetch failed: ' + err.message });
    throw err;
  }

  if (!bundle.ownerDirectory) {
    const msg = `No "Owner Directory" email from AppFolio in the last 35 days. Verify the scheduled report is configured (subject: ${process.env.APPFOLIO_OWNER_DIRECTORY_SUBJECT || 'Owner Directory'}).`;
    logger.error({ msg });
    await notifyFailure({ summary, error: msg });
    throw new Error(msg);
  }

  if (!bundle.generalLedger) {
    const msg = `No "General Ledger" email from AppFolio in the last 4 days. Verify the scheduled report is configured (subject: ${process.env.APPFOLIO_GL_SUBJECT || 'General Ledger'}) and fired this cycle.`;
    logger.error({ msg });
    await notifyFailure({ summary, error: msg });
    throw new Error(msg);
  }

  // ─── 2. Parse ─────────────────────────────────────────────────────────────
  const directory = parseOwnerDirectory(bundle.ownerDirectory.buffer);
  const gl = parseGeneralLedger(bundle.generalLedger.buffer, period);
  const wos = bundle.openWorkOrders
    ? parseOpenWorkOrders(bundle.openWorkOrders.buffer)
    : { byOwner: {}, byProperty: {}, count: 0 };

  logger.info({
    msg: 'parsed reports',
    directoryRows: directory.rowCount,
    ownerCount: directory.owners.length,
    glRows: gl.totalRows,
    glFiltered: gl.filteredRows,
    propertiesWithActivity: Object.keys(gl.byProperty).length,
    wos: wos.count
  });

  // ─── 3. Join: build per-owner property sections ───────────────────────────
  // Strategy: walk the GL by property → look up the owner from the directory →
  // append a section for that property to the owner's bucket.
  const ownerBuckets = new Map(); // ownerKey -> { owner, propertySections: [] }

  for (const [propertyKey, ledger] of Object.entries(gl.byProperty)) {
    const owner = findOwnerForProperty(directory.byProperty, propertyKey);
    if (!owner) {
      logger.warn({ msg: 'GL property not found in Owner Directory — skipping', property: propertyKey });
      summary.skipped.push({ property: propertyKey, reason: 'no owner mapping in directory' });
      continue;
    }
    const ownerKey = owner.ownerId || owner.ownerName;
    if (!ownerBuckets.has(ownerKey)) {
      ownerBuckets.set(ownerKey, { owner, propertySections: [] });
    }
    ownerBuckets.get(ownerKey).propertySections.push({
      property: propertyKey,
      ledger,
      workOrders: wos.byProperty[propertyKey] || [],
      notables: detectNotables(ledger)
    });
  }

  // ─── 4. Per-owner: render + draft ─────────────────────────────────────────
  for (const { owner, propertySections } of ownerBuckets.values()) {
    if (!owner.ownerEmail) {
      summary.skipped.push({ owner: owner.ownerName, reason: 'no email on file in Owner Directory' });
      logger.warn({ msg: 'skip owner — no email', owner: owner.ownerName });
      continue;
    }

    try {
      // Sort property sections alphabetically for stable output
      propertySections.sort((a, b) => a.property.localeCompare(b.property));

      const html = renderOwnerReport({ owner, period, propertySections });
      const subject = `Your ${period.label} Prosperity Owner Report`;

      const draft = await createDraft({
        to: owner.ownerEmail,
        subject,
        htmlBody: html
      });

      summary.draftsCreated++;
      summary.ownersProcessed++;
      logger.info({
        msg: 'draft created',
        owner: owner.ownerName,
        properties: propertySections.length,
        draftId: draft.id
      });
    } catch (err) {
      summary.errors.push({ owner: owner.ownerName, error: err.message });
      logger.error({ msg: 'owner failed', owner: owner.ownerName, err: err.message });
    }
  }

  summary.elapsedMs = Date.now() - startedAt;
  summary.completedAt = new Date().toISOString();

  await notifySuccess({ summary });
  logger.info({ msg: 'run complete', summary: { ...summary, errors: summary.errors.length } });
  return summary;
}

// Surface obviously notable items so they get called out in the report.
// Currently flags large negatives + line items that look like delinquency reversals.
function detectNotables(ledger) {
  const out = [];
  if (!ledger?.transactions) return out;
  // Big single expenses
  for (const t of ledger.transactions) {
    if (t.debit >= 1000) {
      out.push(`Large expense: ${t.description || t.account} — $${t.debit.toFixed(2)}`);
    }
    if (/delinquen|nsf|bounced|reversal|chargeback/i.test(t.description || '')) {
      out.push(`Flag: ${t.description}`);
    }
  }
  return out.slice(0, 5);
}

function buildPeriodFromOverride({ start, end, payoutDate }) {
  const s = new Date(start);
  const e = new Date(end);
  const p = payoutDate ? new Date(payoutDate) : new Date();
  const fmtPretty = (d) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return {
    cycleType: 'manual-override',
    payoutDate: p.toISOString().slice(0, 10),
    payoutDatePretty: fmtPretty(p),
    start: s.toISOString().slice(0, 10),
    end: e.toISOString().slice(0, 10),
    startPretty: fmtPretty(s),
    endPretty: fmtPretty(e),
    label: `${fmtPretty(s)} – ${fmtPretty(e)}`,
    folderTag: `manual_${start}_${end}`
  };
}

async function notifySuccess({ summary }) {
  const to = process.env.NOTIFY_EMAIL || 'kirk@prosperityindustries.net';
  const lines = [
    `monthly-owner-report run complete (${summary.source})`,
    '',
    `Period: ${summary.period.label}`,
    `Payout date: ${summary.period.payoutDatePretty}`,
    `Started: ${summary.startedAt}`,
    `Elapsed: ${(summary.elapsedMs / 1000).toFixed(1)}s`,
    '',
    `Owners processed: ${summary.ownersProcessed}`,
    `Drafts created: ${summary.draftsCreated}`,
    `Skipped: ${summary.skipped.length}`,
    `Errors: ${summary.errors.length}`,
    ''
  ];
  if (summary.skipped.length) {
    lines.push('SKIPPED:');
    summary.skipped.forEach(s => lines.push(`  - ${s.owner || s.property}: ${s.reason}`));
    lines.push('');
  }
  if (summary.errors.length) {
    lines.push('ERRORS:');
    summary.errors.forEach(e => lines.push(`  - ${e.owner}: ${e.error}`));
    lines.push('');
  }
  lines.push('Drafts are staged in Gmail. Search "Prosperity Owner Report" in your Drafts folder.');

  try {
    await sendNotification({
      to,
      subject: `[owner-report-cron] ${summary.period.label} complete — ${summary.draftsCreated} drafts`,
      body: lines.join('\n')
    });
  } catch (err) {
    logger.error({ msg: 'notify success failed', err: err.message });
  }
}

async function notifyFailure({ summary, error }) {
  const to = process.env.NOTIFY_EMAIL || 'kirk@prosperityindustries.net';
  const body = [
    `monthly-owner-report run FAILED (${summary.source})`,
    '',
    `Period: ${summary.period?.label || 'not resolved'}`,
    `Started: ${summary.startedAt}`,
    '',
    `Error: ${error}`,
    '',
    'No drafts were created. Investigate Railway logs and retry via POST /trigger.'
  ].join('\n');

  try {
    await sendNotification({
      to,
      subject: `[owner-report-cron] FAILED — ${summary.period?.label || 'period unresolved'}`,
      body
    });
  } catch (err) {
    logger.error({ msg: 'notify failure ALSO failed', err: err.message });
  }
}
