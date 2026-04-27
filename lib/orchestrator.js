// Orchestrator — wires everything together. One run = one report cycle.
//
// Flow:
//   1. Resolve reporting period from today's date (or accept override)
//   2. Pull AppFolio scheduled-report emails from Gmail (Owner Statement + Open WOs)
//   3. Parse CSVs into per-owner data
//   4. For each owner: render HTML, create Gmail draft (do NOT send)
//   5. Email Kirk a summary
//
// Failure handling: any single owner failure is logged + counted but doesn't kill the run.

import { resolvePeriod, isOnCycle } from './period-resolver.js';
import { fetchReportBundle } from './report-fetcher.js';
import { parseOwnerStatement, parseOpenWorkOrders } from './csv-parser.js';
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

  // ─── 1. Fetch report emails ────────────────────────────────────────────────
  let bundle;
  try {
    bundle = await fetchReportBundle({ withinDays: 4 });
  } catch (err) {
    logger.error({ msg: 'fetch failed', err: err.message });
    await notifyFailure({ summary, error: 'Gmail fetch failed: ' + err.message });
    throw err;
  }

  if (!bundle.ownerStatement) {
    const msg = 'No Owner Statement (Enhanced) email found in Gmail within last 4 days. Verify AppFolio scheduled report is configured and sending.';
    logger.error({ msg });
    await notifyFailure({ summary, error: msg });
    throw new Error(msg);
  }

  // ─── 2. Parse CSVs ─────────────────────────────────────────────────────────
  const stmt = parseOwnerStatement(bundle.ownerStatement.buffer);
  const wos = bundle.openWorkOrders
    ? parseOpenWorkOrders(bundle.openWorkOrders.buffer)
    : { byOwner: {}, byProperty: {}, count: 0 };

  logger.info({
    msg: 'parsed reports',
    statementRows: stmt.rowCount,
    ownerCount: stmt.owners.length,
    woCount: wos.count
  });

  // ─── 3. Per-owner: render + draft ──────────────────────────────────────────
  for (const owner of stmt.owners) {
    if (!owner.ownerEmail) {
      summary.skipped.push({ owner: owner.ownerName, reason: 'no email on file' });
      logger.warn({ msg: 'skip owner — no email', owner: owner.ownerName });
      continue;
    }

    try {
      const ownerWOs = wos.byOwner[owner.ownerName] || [];
      const html = renderOwnerReport({ owner, period, workOrders: ownerWOs });
      const subject = `Your ${period.label} Prosperity Owner Report`;

      const draft = await createDraft({
        to: owner.ownerEmail,
        subject,
        htmlBody: html
      });

      summary.draftsCreated++;
      summary.ownersProcessed++;
      logger.info({ msg: 'draft created', owner: owner.ownerName, draftId: draft.id });
    } catch (err) {
      summary.errors.push({ owner: owner.ownerName, error: err.message });
      logger.error({ msg: 'owner failed', owner: owner.ownerName, err: err.message });
    }
  }

  summary.elapsedMs = Date.now() - startedAt;
  summary.completedAt = new Date().toISOString();

  // ─── 4. Notify Kirk ────────────────────────────────────────────────────────
  await notifySuccess({ summary });
  logger.info({ msg: 'run complete', summary: { ...summary, errors: summary.errors.length } });
  return summary;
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
    summary.skipped.forEach(s => lines.push(`  - ${s.owner}: ${s.reason}`));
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
