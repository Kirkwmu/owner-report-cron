// Branded HTML owner report — Prosperity REIS look from CLAUDE.md.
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

function lineItemRow(item) {
  const amount = item.net !== 0 ? item.net : (item.income - item.expense);
  const color = amount >= 0 ? COLORS.positive : COLORS.negative;
  return `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${COLORS.muted};font-size:13px;">${escapeHtml(item.date)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;">${escapeHtml(item.property)}${item.unit ? ' / ' + escapeHtml(item.unit) : ''}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;">${escapeHtml(item.description)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${color};font-size:13px;text-align:right;font-variant-numeric:tabular-nums;">${fmtMoney(amount)}</td>
    </tr>
  `;
}

function workOrderRow(wo) {
  const cost = wo.estimatedCost ? fmtMoney(wo.estimatedCost) : '—';
  return `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${COLORS.muted};font-size:13px;">${escapeHtml(wo.created)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;">${escapeHtml(wo.property)}${wo.unit ? ' / ' + escapeHtml(wo.unit) : ''}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;">${escapeHtml(wo.description)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:${COLORS.muted};font-size:12px;">${escapeHtml(wo.status)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid ${COLORS.divider};color:#e8e0d6;font-size:13px;text-align:right;">${cost}</td>
    </tr>
  `;
}

export function renderOwnerReport({ owner, period, workOrders = [] }) {
  const items = (owner.lineItems || []).map(lineItemRow).join('');
  const wos = workOrders.length
    ? `<tr>${workOrders.map(workOrderRow).join('</tr><tr>')}</tr>`
    : `<tr><td colspan="5" style="padding:20px 12px;color:${COLORS.muted};text-align:center;font-size:13px;font-style:italic;">No open work orders for this period.</td></tr>`;

  const netColor = owner.netToOwner >= 0 ? COLORS.positive : COLORS.negative;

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
      <table role="presentation" width="680" cellpadding="0" cellspacing="0" style="max-width:680px;background:radial-gradient(circle at top left, #1a1410 0%, ${COLORS.bgDark} 60%);border:1px solid ${COLORS.divider};border-radius:8px;overflow:hidden;">

        <!-- Logo header -->
        <tr><td style="padding:32px 40px 24px 40px;text-align:center;border-bottom:1px solid ${COLORS.divider};">
          <img src="${LOGO_URL}" alt="Prosperity REIS" width="320" style="max-width:320px;height:auto;display:inline-block;">
        </td></tr>

        <!-- Period header -->
        <tr><td style="padding:32px 40px 8px 40px;">
          <div style="font-family:'Cinzel',serif;font-size:11px;letter-spacing:3px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:8px;">Owner Statement</div>
          <h1 style="font-family:'Cinzel',serif;font-size:26px;color:${COLORS.primary};margin:0 0 8px 0;font-weight:600;letter-spacing:1px;">${escapeHtml(owner.ownerName || 'Property Owner')}</h1>
          <div style="font-size:14px;color:${COLORS.muted};margin-bottom:24px;">Reporting period: <span style="color:#e8e0d6;">${escapeHtml(period.label)}</span></div>
        </td></tr>

        <!-- Net to owner big number -->
        <tr><td style="padding:0 40px 32px 40px;">
          <div style="background:rgba(255,255,255,0.02);border:1px solid ${COLORS.divider};border-radius:6px;padding:24px;text-align:center;">
            <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:8px;">Net distribution — paid ${escapeHtml(period.payoutDatePretty)}</div>
            <div style="font-family:'Cinzel',serif;font-size:42px;color:${COLORS.highlight};font-weight:600;font-variant-numeric:tabular-nums;">${fmtMoney(owner.netToOwner)}</div>
            <div style="font-size:12px;color:${COLORS.muted};margin-top:12px;font-style:italic;">Your ${escapeHtml(period.payoutDatePretty)} distribution covers collections from ${escapeHtml(period.startPretty)} through ${escapeHtml(period.endPretty)}.</div>
          </div>
        </td></tr>

        <!-- Income / Expense breakdown -->
        <tr><td style="padding:0 40px 24px 40px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td width="50%" style="padding:16px;border:1px solid ${COLORS.divider};border-radius:6px 0 0 6px;border-right:none;">
                <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:6px;">Income</div>
                <div style="font-family:'Cinzel',serif;font-size:22px;color:${COLORS.positive};font-weight:600;">${fmtMoney(owner.totalIncome)}</div>
              </td>
              <td width="50%" style="padding:16px;border:1px solid ${COLORS.divider};border-radius:0 6px 6px 0;">
                <div style="font-size:11px;letter-spacing:2px;color:${COLORS.muted};text-transform:uppercase;margin-bottom:6px;">Expenses</div>
                <div style="font-family:'Cinzel',serif;font-size:22px;color:${COLORS.negative};font-weight:600;">${fmtMoney(owner.totalExpense)}</div>
              </td>
            </tr>
          </table>
        </td></tr>

        <!-- Line items -->
        <tr><td style="padding:0 40px 24px 40px;">
          <h2 style="font-family:'Cinzel',serif;font-size:16px;color:${COLORS.primary};margin:24px 0 12px 0;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Transaction Detail</h2>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${COLORS.divider};border-radius:6px;overflow:hidden;">
            <thead>
              <tr style="background:rgba(193,149,117,0.06);">
                <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Date</th>
                <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Property</th>
                <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Description</th>
                <th style="padding:10px 12px;text-align:right;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Amount</th>
              </tr>
            </thead>
            <tbody>${items}</tbody>
          </table>
        </td></tr>

        <!-- Open work orders -->
        <tr><td style="padding:0 40px 24px 40px;">
          <h2 style="font-family:'Cinzel',serif;font-size:16px;color:${COLORS.primary};margin:24px 0 12px 0;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Open Work Orders</h2>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${COLORS.divider};border-radius:6px;overflow:hidden;">
            <thead>
              <tr style="background:rgba(193,149,117,0.06);">
                <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Created</th>
                <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Property</th>
                <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Description</th>
                <th style="padding:10px 12px;text-align:left;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Status</th>
                <th style="padding:10px 12px;text-align:right;color:${COLORS.muted};font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:600;">Est. Cost</th>
              </tr>
            </thead>
            <tbody>${wos}</tbody>
          </table>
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
