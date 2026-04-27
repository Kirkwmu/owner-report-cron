// owner-report-cron — Express + node-cron entrypoint.
// Replaces the Cowork monthly-owner-report task. Token cost: 0 during execution.

import express from 'express';
import cron from 'node-cron';
import { runReportCycle } from './lib/orchestrator.js';
import { logger } from './lib/logger.js';

const app = express();
app.use(express.json({ limit: '2mb' }));

// ─── Auth middleware (header: x-api-key OR Authorization: Bearer <key>) ──────
function requireApiKey(req, res, next) {
  const expected = process.env.API_KEY;
  if (!expected) return res.status(500).json({ error: 'API_KEY not configured' });

  const headerKey = req.get('x-api-key');
  const bearer = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const provided = headerKey || bearer;

  if (provided !== expected) return res.status(401).json({ error: 'unauthorized' });
  next();
}

// ─── Routes ─────────────────────────────────────────────────────────────────
app.get('/', (_req, res) => res.json({
  service: 'owner-report-cron',
  status: 'ok',
  schedule: process.env.CRON_SCHEDULE || '0 10 7,23 * *',
  tz: process.env.TZ || 'America/New_York',
  endpoints: ['POST /trigger (auth)', 'GET /health']
}));

app.get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

app.post('/trigger', requireApiKey, async (req, res) => {
  // Manual trigger — accepts optional { period: { start: 'YYYY-MM-DD', end: 'YYYY-MM-DD' } }.
  // Without period, auto-resolves based on today's date (7th/23rd cycle logic).
  const period = req.body?.period;
  logger.info({ msg: 'manual trigger received', period });

  try {
    // Fire-and-forget — return 202 immediately, log results, email summary on completion.
    runReportCycle({ period, source: 'manual' }).catch(err => {
      logger.error({ msg: 'manual run failed', err: err.message, stack: err.stack });
    });
    res.status(202).json({ accepted: true, period: period || 'auto-resolved' });
  } catch (err) {
    logger.error({ msg: 'trigger error', err: err.message });
    res.status(500).json({ error: err.message });
  }
});

// ─── Cron ───────────────────────────────────────────────────────────────────
const schedule = process.env.CRON_SCHEDULE || '0 10 7,23 * *';
const tz = process.env.TZ || 'America/New_York';

cron.schedule(schedule, async () => {
  logger.info({ msg: 'cron fired', schedule, tz });
  try {
    await runReportCycle({ source: 'cron' });
  } catch (err) {
    logger.error({ msg: 'cron run failed', err: err.message, stack: err.stack });
  }
}, { timezone: tz });

// ─── Boot ───────────────────────────────────────────────────────────────────
const port = process.env.PORT || 3000;
app.listen(port, () => {
  logger.info({
    msg: 'owner-report-cron started',
    port,
    schedule,
    tz,
    nextCronInterpretation: 'fires at 10:00 ET on the 7th and 23rd of each month'
  });
});
