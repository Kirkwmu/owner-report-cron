// Parse AppFolio scheduled-report CSVs into per-owner data structures.
//
// AppFolio's "Owner Statement (Enhanced)" CSV typically has these columns
// (column names vary slightly by AppFolio version — the parser is tolerant):
//   Owner Name, Owner ID, Owner Email, Property Code, Unit, Date,
//   Description, Reference, Income, Expense, Net, Balance
//
// "Open Work Orders" CSV columns (typical):
//   Property Code, Unit, WO #, Created Date, Vendor, Status, Priority,
//   Description, Estimated Cost, Owner Name
//
// If AppFolio later changes column headers, only the header-mapping helpers
// below need to change.

import { parse } from 'csv-parse/sync';

// ─── Header normalization ────────────────────────────────────────────────────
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
    if (idx !== undefined && row[idx] !== undefined && row[idx] !== '') return row[idx];
  }
  return '';
}

function toMoney(s) {
  if (s === null || s === undefined || s === '') return 0;
  // Strip currency symbols, commas, parentheses (negative).
  const str = String(s).trim();
  const neg = /^\(.*\)$/.test(str);
  const clean = str.replace(/[$,\s()]/g, '');
  const n = parseFloat(clean);
  if (Number.isNaN(n)) return 0;
  return neg ? -n : n;
}

// ─── Owner Statement parser ──────────────────────────────────────────────────
export function parseOwnerStatement(buffer) {
  const text = buffer.toString('utf8');
  const rows = parse(text, {
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true
  });

  if (rows.length < 2) return { owners: [], rowCount: 0 };

  const headerMap = buildHeaderMap(rows[0]);
  const owners = new Map();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const ownerId = pick(row, headerMap, 'owner_id', 'ownerid', 'owner');
    const ownerName = pick(row, headerMap, 'owner_name', 'name');
    const ownerEmail = pick(row, headerMap, 'owner_email', 'email');
    if (!ownerId && !ownerName) continue;

    const key = ownerId || ownerName;
    if (!owners.has(key)) {
      owners.set(key, {
        ownerId,
        ownerName,
        ownerEmail,
        lineItems: [],
        totalIncome: 0,
        totalExpense: 0,
        netToOwner: 0,
        endingBalance: 0
      });
    }

    const owner = owners.get(key);
    const income = toMoney(pick(row, headerMap, 'income', 'amount_in', 'credit'));
    const expense = toMoney(pick(row, headerMap, 'expense', 'amount_out', 'debit'));
    const net = toMoney(pick(row, headerMap, 'net', 'net_amount'));
    const balance = toMoney(pick(row, headerMap, 'balance', 'ending_balance'));

    owner.lineItems.push({
      property: pick(row, headerMap, 'property_code', 'property'),
      unit: pick(row, headerMap, 'unit'),
      date: pick(row, headerMap, 'date'),
      description: pick(row, headerMap, 'description', 'memo'),
      reference: pick(row, headerMap, 'reference', 'ref'),
      income,
      expense,
      net
    });

    owner.totalIncome += income;
    owner.totalExpense += expense;
    owner.netToOwner += net || (income - expense);
    if (balance) owner.endingBalance = balance;  // last non-zero balance wins
  }

  return {
    owners: Array.from(owners.values()),
    rowCount: rows.length - 1
  };
}

// ─── Open Work Orders parser ─────────────────────────────────────────────────
export function parseOpenWorkOrders(buffer) {
  const text = buffer.toString('utf8');
  const rows = parse(text, {
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true
  });

  if (rows.length < 2) return { byOwner: {}, byProperty: {}, count: 0 };

  const headerMap = buildHeaderMap(rows[0]);
  const byOwner = {};
  const byProperty = {};

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const ownerName = pick(row, headerMap, 'owner_name', 'owner');
    const property = pick(row, headerMap, 'property_code', 'property');
    if (!property && !ownerName) continue;

    const wo = {
      property,
      unit: pick(row, headerMap, 'unit'),
      number: pick(row, headerMap, 'wo', 'work_order', 'wo_number'),
      created: pick(row, headerMap, 'created_date', 'created'),
      vendor: pick(row, headerMap, 'vendor', 'assigned_vendor'),
      status: pick(row, headerMap, 'status'),
      priority: pick(row, headerMap, 'priority'),
      description: pick(row, headerMap, 'description', 'summary'),
      estimatedCost: toMoney(pick(row, headerMap, 'estimated_cost', 'estimate'))
    };

    if (ownerName) {
      (byOwner[ownerName] = byOwner[ownerName] || []).push(wo);
    }
    if (property) {
      (byProperty[property] = byProperty[property] || []).push(wo);
    }
  }

  return {
    byOwner,
    byProperty,
    count: rows.length - 1
  };
}
