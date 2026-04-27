import { parseOwnerStatement, parseOpenWorkOrders } from './lib/csv-parser.js';

// Synthetic AppFolio-shaped Owner Statement
const stmtCsv = `Owner Name,Owner ID,Owner Email,Property Code,Unit,Date,Description,Reference,Income,Expense,Net,Balance
"Smith, John",O-1001,john@example.com,PROP-A,1,2026-04-03,Rent collected,RNT-001,"$1,500.00","$0.00","$1,500.00","$1,500.00"
"Smith, John",O-1001,john@example.com,PROP-A,1,2026-04-05,Mgmt fee,MGT-001,"$0.00","$120.00","-$120.00","$1,380.00"
"Smith, John",O-1001,john@example.com,PROP-A,1,2026-04-10,Plumbing repair,WO-451,"$0.00","$280.00","-$280.00","$1,100.00"
"Doe, Jane",O-1002,jane@example.com,PROP-B,2,2026-04-02,Rent collected,RNT-002,"$2,200.00","$0.00","$2,200.00","$2,200.00"
"Doe, Jane",O-1002,jane@example.com,PROP-B,2,2026-04-05,Mgmt fee,MGT-002,"$0.00","$176.00","-$176.00","$2,024.00"
`;

const wosCsv = `Property Code,Unit,WO #,Created Date,Vendor,Status,Priority,Description,Estimated Cost,Owner Name
PROP-A,1,WO-451,2026-04-08,Meza Plumbing,Open,Normal,Leaky faucet repair,"$280.00","Smith, John"
PROP-B,2,WO-452,2026-04-12,JR HVAC,In Progress,Low,Annual A/C tune-up,"$150.00","Doe, Jane"
`;

const stmt = parseOwnerStatement(Buffer.from(stmtCsv));
console.log('OWNERS:', stmt.owners.length);
stmt.owners.forEach(o => {
  console.log(`  ${o.ownerName} (${o.ownerId}) ${o.ownerEmail}`);
  console.log(`    income: $${o.totalIncome}  expense: $${o.totalExpense}  net: $${o.netToOwner}  ending: $${o.endingBalance}`);
  console.log(`    line items: ${o.lineItems.length}`);
});

const wos = parseOpenWorkOrders(Buffer.from(wosCsv));
console.log('\nWOs by owner:');
Object.entries(wos.byOwner).forEach(([o, list]) => {
  console.log(`  ${o}: ${list.length} WOs`);
  list.forEach(w => console.log(`    ${w.number} @ ${w.property}/${w.unit} — ${w.status} — $${w.estimatedCost}`));
});

// Sanity: Smith's net should be 1500-120-280 = 1100
const smith = stmt.owners.find(o => o.ownerName.includes('Smith'));
const expected = 1100;
const ok = Math.abs(smith.netToOwner - expected) < 0.01;
console.log(`\nSmith net check: ${ok ? 'PASS' : 'FAIL'} (got ${smith.netToOwner}, expected ${expected})`);
process.exit(ok ? 0 : 1);
