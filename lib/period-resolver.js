// Resolve the reporting period from today's date using Prosperity's payout cycles.
//   - 7th of month  → covers 16th to last day of PRIOR month  (post-23rd cycle window)
//   - 23rd of month → covers 1st to 15th of CURRENT month     (post-7th cycle window)
//
// If today is "near" 7th/23rd, snap to the corresponding cycle. Otherwise pick
// the cycle that most recently closed.

function lastDayOfPriorMonth(date) {
  const d = new Date(date);
  d.setDate(1);          // 1st of current
  d.setDate(0);          // → last day of prior month
  return d;
}

function fmt(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function fmtPretty(d) {
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export function resolvePeriod(today = new Date()) {
  const day = today.getDate();
  let cycleType, payoutDate, start, end;

  if (day >= 5 && day <= 12) {
    // 7th cycle (or near-7th catch-up): collection window is 16th–EOM prior month
    cycleType = 'post-23rd';
    payoutDate = new Date(today.getFullYear(), today.getMonth(), 7);
    end = lastDayOfPriorMonth(today);
    start = new Date(end.getFullYear(), end.getMonth(), 16);
  } else if (day >= 21 && day <= 28) {
    // 23rd cycle (or near-23rd catch-up): collection window is 1st–15th current month
    cycleType = 'post-7th';
    payoutDate = new Date(today.getFullYear(), today.getMonth(), 23);
    start = new Date(today.getFullYear(), today.getMonth(), 1);
    end = new Date(today.getFullYear(), today.getMonth(), 15);
  } else if (day < 5) {
    // Way off — most recent close was 23rd of last month → 1st-15th of last month window
    cycleType = 'post-7th';
    const prior = new Date(today.getFullYear(), today.getMonth() - 1, 23);
    payoutDate = prior;
    start = new Date(prior.getFullYear(), prior.getMonth(), 1);
    end = new Date(prior.getFullYear(), prior.getMonth(), 15);
  } else {
    // 13–20 or 29–31 — catch-up to the most recent cycle
    if (day < 16) {
      // closer to 23rd of prior month? No — the most recent close was the 7th of this month
      cycleType = 'post-23rd';
      payoutDate = new Date(today.getFullYear(), today.getMonth(), 7);
      end = lastDayOfPriorMonth(today);
      start = new Date(end.getFullYear(), end.getMonth(), 16);
    } else {
      // 29–31: most recent close was the 23rd of this month
      cycleType = 'post-7th';
      payoutDate = new Date(today.getFullYear(), today.getMonth(), 23);
      start = new Date(today.getFullYear(), today.getMonth(), 1);
      end = new Date(today.getFullYear(), today.getMonth(), 15);
    }
  }

  return {
    cycleType,
    payoutDate: fmt(payoutDate),
    payoutDatePretty: fmtPretty(payoutDate),
    start: fmt(start),
    end: fmt(end),
    startPretty: fmtPretty(start),
    endPretty: fmtPretty(end),
    label: `${fmtPretty(start)} – ${fmtPretty(end)}`,
    folderTag: `${start.getFullYear()}_${String(start.getMonth() + 1).padStart(2, '0')}_${cycleType.replace('-', '_')}`
  };
}

export function isOnCycle(today = new Date()) {
  const day = today.getDate();
  return day === 7 || day === 8 || day === 23 || day === 24;
}
