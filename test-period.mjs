import { resolvePeriod, isOnCycle } from './lib/period-resolver.js';

const cases = [
  ['2026-04-07', { cycleType: 'post-23rd', start: '2026-03-16', end: '2026-03-31' }],
  ['2026-04-08', { cycleType: 'post-23rd', start: '2026-03-16', end: '2026-03-31' }],
  ['2026-04-23', { cycleType: 'post-7th',  start: '2026-04-01', end: '2026-04-15' }],
  ['2026-04-24', { cycleType: 'post-7th',  start: '2026-04-01', end: '2026-04-15' }],
  ['2026-04-25', { cycleType: 'post-7th',  start: '2026-04-01', end: '2026-04-15' }],
  ['2026-04-26', { cycleType: 'post-7th',  start: '2026-04-01', end: '2026-04-15' }],
  ['2026-04-12', { cycleType: 'post-23rd', start: '2026-03-16', end: '2026-03-31' }],
  ['2026-05-01', { cycleType: 'post-7th',  start: '2026-04-01', end: '2026-04-15' }],
];

let pass = 0, fail = 0;
for (const [dateStr, expected] of cases) {
  const d = new Date(dateStr + 'T12:00:00');
  const p = resolvePeriod(d);
  const ok = p.cycleType === expected.cycleType && p.start === expected.start && p.end === expected.end;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${dateStr}  →  ${p.cycleType}  ${p.start} → ${p.end}`);
  if (!ok) console.log(`            expected: ${expected.cycleType} ${expected.start} → ${expected.end}`);
  ok ? pass++ : fail++;
}
console.log(`\n${pass} passed, ${fail} failed`);
