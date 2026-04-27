import { parseOwnerStatement, parseOpenWorkOrders } from './lib/csv-parser.js';
import { renderOwnerReport } from './lib/report-template.js';
import { resolvePeriod } from './lib/period-resolver.js';
import fs from 'fs';

const stmtCsv = `Owner Name,Owner ID,Owner Email,Property Code,Unit,Date,Description,Reference,Income,Expense,Net,Balance
"Smith, John",O-1001,john@example.com,PROP-A,1,2026-04-03,Rent collected — April,RNT-001,"$1,500.00","$0.00","$1,500.00","$1,500.00"
"Smith, John",O-1001,john@example.com,PROP-A,1,2026-04-05,Management fee (8%),MGT-001,"$0.00","$120.00","-$120.00","$1,380.00"
"Smith, John",O-1001,john@example.com,PROP-A,1,2026-04-10,Plumbing repair — leaky faucet,WO-451,"$0.00","$280.00","-$280.00","$1,100.00"
`;
const wosCsv = `Property Code,Unit,WO #,Created Date,Vendor,Status,Priority,Description,Estimated Cost,Owner Name
PROP-A,1,WO-453,2026-04-22,Meza Plumbing,Open,Normal,Garbage disposal needs replacement,"$340.00","Smith, John"
`;

const stmt = parseOwnerStatement(Buffer.from(stmtCsv));
const wos = parseOpenWorkOrders(Buffer.from(wosCsv));
const period = resolvePeriod(new Date('2026-04-23T12:00:00'));
const html = renderOwnerReport({
  owner: stmt.owners[0],
  period,
  workOrders: wos.byOwner['Smith, John'] || []
});

fs.writeFileSync('sample-report.html', html);
console.log('Wrote sample-report.html (' + html.length + ' bytes)');
console.log('Period:', period.label);
console.log('Payout date:', period.payoutDatePretty);
console.log('First 200 chars:', html.slice(0, 200).replace(/\n/g, ' '));
