// Parse AppFolio "General Ledger" CSV.
// Returns transactions grouped by property, with cycle-window date filtering applied.
//
// AppFolio's GL CSV typically has columns:
//   Property (or Property Code / Property Name)
//   Account
//   Date (or Posted Date / Trans Date)
//   Description (or Memo)
//   Reference (or Ref / Check #)
//   Debit (or Amount Out / Expense)
//   Credit (or Amount In / Income)
//   Balance (running)
//
// Header naming varies between AppFolio versions and report customizations,
// so the parser uses a lenient pick() helper that tries multiple candidate
// column names in order.

import { parse } from 'csv-parse/sync';

function normalizeHeader(h) {
  return String(h || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function buildHeaderMap(headers) {
  const map = {};
  headers.forEach((h, i) => { map[normalizeHeader(h)] = i; });
  return map;
}

function pick(row, headerMap, ...candidates) {
  for (const c of candidates) {
    const idx = headerMap[normalizeHeader(c)];
    if (idx !== undefined && row[idx] !== undefined && row[idx] !== '') return String(row[idx]).trim();
  }
  return '';
}

function toMoney(s) {
  if (s === null || s === undefined || s === '') return 0;
  const str = String(s).trim();
  const neg = /^\(.*\)$/.test(str);
  const clean = str.replace(/[$,\s()]/g, '');
  const n = parseFloat(clean);
  if (Number.isNaN(n)) return 0;
  return neg ? -n : n;
}

// Parse YYYY-MM-DD, M/D/YYYY, and MM/DD/YYYY into a Date at local midnight.
function toDate(s) {
  if (!s) return null;
  const str = String(s).trim();
  // ISO-ish
  const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return new Date(parseInt(iso[1]), parseInt(iso[2]) - 1, parseInt(iso[3]));
  // M/D/YYYY or MM/DD/YYYY (the most common AppFolio shape)
  const us = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (us) {
    const yr = parseInt(us[3]);
    const yyyy = yr < 100 ? 2000 + yr : yr;
    return new Date(yyyy, parseInt(us[1]) - 1, parseInt(us[2]));
  }
  // Fallback to native parse
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

// Some AppFolio CSV exports stuff section headers / subtotal rows in between
// real data rows. Detect and skip.
function looksLikeSubtotalRow(row) {
  const joined = row.filter(Boolean).join(' ').toLowerCase();
  return /^(total|subtotal|grand total|net change|beginning balance|ending balance)\b/.test(joined);
}

/**
 * Parse a General Ledger CSV.
 *
 * @param {Buffer} buffer  Raw CSV bytes
 * @param {Object} period  Cycle period from period-resolver: { start: 'YYYY-MM-DD', end: 'YYYY-MM-DD' }
 * @returns {Object}  { byProperty, totalRows, filteredRows, dateRange }
 */
export function parseGeneralLedger(buffer, period) {
  const text = buffer.toString('utf8');
  const rows = parse(text, {
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true
  });

  if (rows.length < 2) return { byProperty: {}, totalRows: 0, filteredRows: 0 };

  const headerMap = buildHeaderMap(rows[0]);
  const byProperty = {};

  const startDate = period?.start ? toDate(period.start) : null;
  const endDate = period?.end ? toDate(period.end) : null;

  let filtered = 0;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (looksLikeSubtotalRow(row)) continue;

    const property = pick(row, headerMap,
      'property', 'property_code', 'property_name', 'property_address');
    if (!property) continue;  // skip rows without a property

    const dateStr = pick(row, headerMap,
      'date', 'posted_date', 'posted_on', 'trans_date', 'transaction_date');
    const txDate = toDate(dateStr);

    // Apply cycle-window filter — drop transactions outside the period.
    if (startDate && endDate && txDate) {
      if (txDate < startDate || txDate > endDate) {
        filtered++;
        continue;
      }
    }

    const account = pick(row, headerMap, 'account', 'account_name', 'gl_account');
    const description = pick(row, headerMap, 'description', 'memo', 'notes');
    const reference = pick(row, headerMap, 'reference', 'ref', 'ref_num', 'check_number', 'check_num');
    const debit = toMoney(pick(row, headerMap, 'debit', 'amount_out', 'expense', 'expenses'));
    const credit = toMoney(pick(row, headerMap, 'credit', 'amount_in', 'income'));
    const explicitNet = pick(row, headerMap, 'net', 'net_amount', 'amount');
    const net = explicitNet ? toMoney(explicitNet) : (credit - debit);

    if (!byProperty[property]) {
      byProperty[property] = {
        property,
        transactions: [],
        totalIncome: 0,
        totalExpense: 0,
        netToOwner: 0
      };
    }
    const bucket = byProperty[property];
    bucket.transactions.push({
      date: dateStr,
      account,
      description,
      reference,
      debit,
      credit,
      net
    });
    bucket.totalIncome += credit;
    bucket.totalExpense += debit;
    bucket.netToOwner += net;
  }

  // Sort each property's transactions by date ascending for readable display
  for (const p of Object.values(byProperty)) {
    p.transactions.sort((a, b) => {
      const da = toDate(a.date) || new Date(0);
      const db = toDate(b.date) || new Date(0);
      return da - db;
    });
  }

  return {
    byProperty,
    totalRows: rows.length - 1,
    filteredRows: filtered,
    dateRange: period ? { start: period.start, end: period.end } : null
  };
}
