import { parseGeneralLedger } from './lib/gl-parser.js';
import { parseOwnerDirectory, findOwnerForProperty } from './lib/owner-directory-parser.js';
import { renderOwnerReport } from './lib/report-template.js';
import { resolvePeriod } from './lib/period-resolver.js';
import fs from 'fs';

const directoryCsv = `Owner Name,Owner ID,Email,Phone,Properties
"Smith, John",O-1001,john@example.com,(555) 111-2222,"PROP-A,PROP-B"
"Doe, Jane",O-1002,jane@example.com,(555) 333-4444,"PROP-C"
"Investor LLC",O-1003,investor@example.com,(555) 555-5555,"PROP-D,PROP-E,PROP-F"
`;

// Properly-quoted amounts (real AppFolio CSVs always quote money fields with commas)
const glCsv = `Property,Account,Date,Description,Reference,Debit,Credit
PROP-A,Rental Income,4/3/2026,Rent collected — April,RNT-001,"$0.00","$1,500.00"
PROP-A,Management Fee,4/5/2026,Mgmt fee (8%),MGT-001,"$120.00","$0.00"
PROP-A,Repairs & Maintenance,4/10/2026,Plumbing repair — leaky faucet,WO-451,"$280.00","$0.00"
PROP-B,Rental Income,4/4/2026,Rent collected — April,RNT-002,"$0.00","$2,200.00"
PROP-B,Management Fee,4/5/2026,Mgmt fee (8%),MGT-002,"$176.00","$0.00"
PROP-C,Rental Income,4/2/2026,Rent collected,RNT-003,"$0.00","$1,800.00"
PROP-C,Management Fee,4/5/2026,Mgmt fee,MGT-003,"$144.00","$0.00"
PROP-C,Property Insurance,4/12/2026,Annual policy renewal,INS-001,"$1,250.00","$0.00"
PROP-D,Rental Income,4/3/2026,Rent collected,RNT-004,"$0.00","$2,500.00"
PROP-D,Management Fee,4/5/2026,Mgmt fee,MGT-004,"$200.00","$0.00"
PROP-E,Rental Income,4/3/2026,Rent collected,RNT-005,"$0.00","$1,950.00"
PROP-F,Rental Income,4/3/2026,Rent collected,RNT-006,"$0.00","$2,100.00"
PROP-F,Repairs,4/15/2026,NSF reversal — tenant chargeback,REV-001,"$2,100.00","$0.00"
PROP-F,Out Of Window,3/30/2026,Should be filtered out,X,"$50.00","$0.00"
`;

const period = resolvePeriod(new Date('2026-04-23T12:00:00'));
console.log('Period:', period.label);

const dir = parseOwnerDirectory(Buffer.from(directoryCsv));
console.log(`Owner Directory: ${dir.owners.length} owners, ${Object.keys(dir.byProperty).length} property mappings`);

const gl = parseGeneralLedger(Buffer.from(glCsv), period);
console.log(`GL: ${gl.totalRows} rows, ${gl.filteredRows} filtered out (window enforcement)`);

const ownerBuckets = new Map();
for (const [propKey, ledger] of Object.entries(gl.byProperty)) {
  const owner = findOwnerForProperty(dir.byProperty, propKey);
  if (!owner) continue;
  const key = owner.ownerId || owner.ownerName;
  if (!ownerBuckets.has(key)) ownerBuckets.set(key, { owner, propertySections: [] });
  ownerBuckets.get(key).propertySections.push({ property: propKey, ledger, workOrders: [], notables: [] });
}

let pass = 0, fail = 0;
const checks = [
  { owner: 'Smith, John',  expected: (1500-120-280) + (2200-176) },  // 1100 + 2024 = 3124
  { owner: 'Doe, Jane',    expected: (1800-144-1250) },              // 406
  { owner: 'Investor LLC', expected: (2500-200) + 1950 + (2100-2100) } // 2300 + 1950 + 0 = 4250
];
for (const { owner, expected } of checks) {
  const bucket = Array.from(ownerBuckets.values()).find(b => b.owner.ownerName === owner);
  if (!bucket) { console.log(`FAIL  ${owner} — no bucket`); fail++; continue; }
  const actual = bucket.propertySections.reduce((s, ps) => s + ps.ledger.netToOwner, 0);
  const ok = Math.abs(actual - expected) < 0.01;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${owner}: net = $${actual.toFixed(2)} (expected $${expected.toFixed(2)})`);
  ok ? pass++ : fail++;
}

// Confirm out-of-window row was filtered out
const propF = gl.byProperty['PROP-F'];
const filteredOk = propF && propF.transactions.length === 2 && gl.filteredRows === 1;
console.log(`${filteredOk ? 'PASS' : 'FAIL'}  Date filter: PROP-F has ${propF?.transactions.length} txns (expected 2), ${gl.filteredRows} filtered out (expected 1)`);
filteredOk ? pass++ : fail++;

// Render Investor LLC report (multi-property)
const investor = Array.from(ownerBuckets.values()).find(b => b.owner.ownerName === 'Investor LLC');
if (investor) {
  investor.propertySections.sort((a, b) => a.property.localeCompare(b.property));
  // Add a synthetic notable to test the warning block
  investor.propertySections[2].notables = ['Flag: NSF reversal — tenant chargeback'];
  const html = renderOwnerReport({ owner: investor.owner, period, propertySections: investor.propertySections });
  fs.writeFileSync('sample-v2-report.html', html);
  console.log(`\nWrote sample-v2-report.html (${html.length} bytes) — multi-property report for Investor LLC`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
