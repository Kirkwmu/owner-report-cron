// Manually trigger a run from your laptop without going through Railway's HTTP layer.
// Useful for testing locally or running a one-off backfill.
//
//   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REFRESH_TOKEN=... \
//   node scripts/trigger-local.js                     # auto-resolve period
//   node scripts/trigger-local.js 2026-04-01 2026-04-15  # explicit period

import { runReportCycle } from '../lib/orchestrator.js';

const [start, end] = process.argv.slice(2);
const opts = start && end
  ? { period: { start, end }, source: 'local-script' }
  : { source: 'local-script' };

runReportCycle(opts)
  .then(s => {
    console.log('\n=== SUMMARY ===');
    console.log(JSON.stringify(s, null, 2));
    process.exit(0);
  })
  .catch(err => {
    console.error('FAILED:', err.message);
    console.error(err.stack);
    process.exit(1);
  });
