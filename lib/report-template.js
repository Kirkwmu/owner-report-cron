// Branded HTML owner report — Prosperity REIS look.
// Per-property sections grouped under each owner.
// Pure template literals. No LLM calls. No Claude tokens consumed at runtime.

const LOGO_URL = 'https://lirp.cdn-website.com/56517cea/dms3rep/multi/opt/reis_polished_thick_darnened-1920w.png';

const COLORS = {
  primary: '#c19575',
  highlight: '#d4ad8a',
  muted: '#a07a60',
  bgBlack: '#111111',
  bgDark: '#0e0e0e',
  positive: '#68d391',
  negative: '#fc8181',
  divider: 'rgba(193, 149, 117, 0.18)'
};

function fmtMoney(n) {
  const num = Number(n) || 0;
  const sign = num < 0 ? '-' : '';
  return sign + '$' + Math.abs(num).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function txnRow(t) {
  const amt = t.net !== 0 ? t.net : (t.credit - t.debit);
  const color = amt >= 0 ? COLORS.positive : COLORS.negative;
  return `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${COLORS.muted};font-size:13px;white-space:nowrap;">${escapeHtml(t.date)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;">${escapeHtml(t.account)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;">${escapeHtml(t.description)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${COLORS.muted};font-size:12px;">${escapeHtml(t.reference)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${color};font-size:13px;text-align:right;font-variant-numeric:tabular-nums;">${fmtMoney(amt)}</td>
    </tr>
  `;
}

function workOrderRow(wo) {
  const cost = wo.estimatedCost ? fmtMoney(wo.estimatedCost) : '—';
  return `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${COLORS.muted};font-size:13px;white-space:nowrap;">${escapeHtml(wo.created)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;">${escapeHtml(wo.description)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${COLORS.muted};font-size:12px;">${escapeHtml(wo.status)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;text-align:right;">${cost}</td>
    </tr>
  `;
}

function propertySection({ property, ledger, workOrders = [], notables = [] }) {
  const txns = (ledger?.transactions || []).map(txnRow).join('');
  const noTxnNote = txns ? '' : `
    <tr><td colspan="5" style="padding:18px 12px;color:${COLORS.muted};text-align:center;font-size:13px;font-style:italic;">No transactions in this period.</td></tr>
  `;

  const woRows = workOrders.length
    ? workOrders.map(workOrderRow).join('')
    : `<tr><td colspan="4" style="padding:14px 12px;color:${COLORS.muted};text-align:center;font-size:13px;font-style:italic;">No open work orders.</td></tr>`;

  const notablesBlock = notables.length
    ? `
      <div style="margin-top:14px;padding:12px 14px;background:rgba(252,129,129,0.06);border-left:3px solid ${COLORS.negative};border-radius:4px;">
        <div style="font-size:11px;letter-spacing:2px;color:${COLORS.negative};text-transform:uppercase;margin-bottom:6px;font-weight:600;">Notables</div>
        ${notables.map(n => `<div style="font-size:13px;color:#e8e0d6;margin-bottom:4px;">• ${escapeHtml(n)}</div>`).join('')}
      </div>
    ` : '';

  const netColor = (ledger?.netToOwner || 0) >= 0 ? COLORS.positive : COLORS.negative;

  return `
    <div style="margin-bottom:36px;padding-bottom:28px;border-bottom:2px solid ${COLORS.divider};">

      <h3 style="font-family:'Cinzel',serif;font-size:18px;color:${COLORS.primary};margin:24px 0 14px 0;font-weight:600;letter-spacing:1px;">${escapeHtml(property)}</h3>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:14px;">
        <tr>
          <td width="33%" style="padding:14px;border:1px solid ${COLORS.divider};border-radius:6px 0 0 6px;border-right:none;">
            <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:6px;">Income</div>
            <div style="font-family:'Cinzel',serif;font-size:18px;color:${COLORS.positive};font-weight:600;">${fmtMoney(ledger?.totalIncome || 0)}</div>
          </td>
          <td width="33%" style="padding:14px;border-top:1px solid ${COLORS.divider};border-bottom:1px solid ${COLORS.divider};">
            <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:6px;">Expenses</div>
            <div style="font-family:'Cinzel',serif;font-size:18px;color:${COLORS.negative};font-weight:600;">${fmtMoney(ledger?.totalExpense || 0)}</div>
          </td>
          <td width="34%" style="padding:14px;border:1px solid ${COLORS.divider};border-radius:0 6px 6px 0;border-left:none;">
            <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:6px;">Net</div>
            <div style="font-family:'Cinzel',serif;font-size:18px;color:${netColor};font-weight:600;">${fmtMoney(ledger?.netToOwner || 0)}</div>
          </td>
        </tr>
      </table>

      <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin:18px 0 8px 0;">Transactions</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${COLORS.divider};border-radius:6px;overflow:hidden;">
        <thead>
          <tr style="background:rgba(193,149,117,0.06);">
            <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Date</th>
            <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Account</th>
            <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Description</th>
            <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Ref</th>
            <th style="padding:10px 12px;text-align:right;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Amount</th>
          </tr>
        </thead>
        <tbody>${txns || noTxnNote}</tbody>
      </table>

      <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin:22px 0 8px 0;">Open Work Orders</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${COLORS.divider};border-radius:6px;overflow:hidden;">
        <thead>
          <tr style="background:rgba(193,149,117,0.06);">
            <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Created</th>
            <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Description</th>
            <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Status</th>
            <th style="padding:10px 12px;text-align:right;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Est. Cost</th>
          </tr>
        </thead>
        <tbody>${woRows}</tbody>
      </table>

      ${notablesBlock}
    </div>
  `;
}

export function renderOwnerReport({ owner, period, propertySections = [] }) {
  // Aggregate totals across all properties for this owner
  let totalIncome = 0, totalExpense = 0, totalNet = 0;
  for (const s of propertySections) {
    totalIncome += s.ledger?.totalIncome || 0;
    totalExpense += s.ledger?.totalExpense || 0;
    totalNet += s.ledger?.netToOwner || 0;
  }
  const netColor = totalNet >= 0 ? COLORS.positive : COLORS.negative;

  const sections = propertySections.map(propertySection).join('') ||
    `<div style="padding:24px;text-align:center;color:${COLORS.muted};font-style:italic;">No property data for this owner in this period.</div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Prosperity Owner Report — ${escapeHtml(period.label)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${COLORS.bgBlack};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e8e0d6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bgBlack};padding:32px 0;">
    <tr><td align="center">
      <table role="presentation" width="720" cellpadding="0" cellspacing="0" style="max-width:720px;background:radial-gradient(circle at top left, #1a1410 0%, ${COLORS.bgDark} 60%);border:1px solid ${COLORS.divider};border-radius:8px;overflow:hidden;">

        <!-- Logo -->
        <tr><td style="padding:32px 40px 24px 40px;text-align:center;border-bottom:1px solid ${COLORS.divider};">
          <img src="${LOGO_URL}" alt="Prosperity REIS" width="320" style="max-width:320px;height:auto;display:inline-block;">
        </td></tr>

        <!-- Period header -->
        <tr><td style="padding:32px 40px 8px 40px;">
          <div style="font-family:'Cinzel',serif;font-size:11px;letter-spacing:3px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:8px;">Owner Report</div>
          <h1 style="font-family:'Cinzel',serif;font-size:26px;color:${COLORS.primary};margin:0 0 8px 0;font-weight:600;letter-spacing:1px;">${escapeHtml(owner.ownerName || 'Property Owner')}</h1>
          <div style="font-size:14px;color:${COLORS.muted};margin-bottom:24px;">Reporting period: <span style="color:#e8e0d6;">${escapeHtml(period.label)}</span></div>
        </td></tr>

        <!-- Total distribution -->
        <tr><td style="padding:0 40px 28px 40px;">
          <div style="background:rgba(255,255,255,0.02);border:1px solid ${COLORS.divider};border-radius:6px;padding:24px;text-align:center;">
            <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:8px;">Net distribution — paid ${escapeHtml(period.payoutDatePretty)}</div>
            <div style="font-family:'Cinzel',serif;font-size:42px;color:${COLORS.highlight};font-weight:600;font-variant-numeric:tabular-nums;">${fmtMoney(totalNet)}</div>
            <div style="font-size:12px;color:${COLORS.muted};margin-top:12px;font-style:italic;">Your ${escapeHtml(period.payoutDatePretty)} distribution covers collections from ${escapeHtml(period.startPretty)} through ${escapeHtml(period.endPretty)}, broken out by property below.</div>
          </div>
        </td></tr>

        <!-- Per-property sections -->
        <tr><td style="padding:0 40px 0 40px;">
          <h2 style="font-family:'Cinzel',serif;font-size:16px;color:${COLORS.primary};margin:8px 0 4px 0;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Properties</h2>
          ${sections}
        </td></tr>

        <!-- Footer -->
        <tr><td style="padding:24px 40px 32px 40px;border-top:1px solid ${COLORS.divider};text-align:center;">
          <div style="font-family:'Cinzel',serif;font-size:11px;letter-spacing:3px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:8px;">Prosperity Real Estate Investment Services</div>
          <div style="font-size:12px;color:${COLORS.muted};">Questions? Reply to this email and we'll get back to you.</div>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
