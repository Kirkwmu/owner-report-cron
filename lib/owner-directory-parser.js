// Parse AppFolio "Owner Directory" CSV.
// Builds property -> {ownerName, ownerEmail, ownerId} mapping plus a flat owner list.
//
// AppFolio's Owner Directory typically exposes one row per owner with columns
// like:  Owner Name, Email, Phone, Address, Properties (comma-separated codes/names).
// Sometimes one row per (owner, property) pair. The parser handles both shapes.
//
// As with the GL parser, header names vary by AppFolio version, so the column
// lookup is lenient — if AppFolio renames a column, add another candidate to
// the relevant pick() call rather than rewriting the parser.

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

// Properties may arrive as a single comma/semicolon-separated string. Split tolerantly.
function splitProperties(s) {
  if (!s) return [];
  return String(s)
    .split(/[,;]|\s+•\s+|\n+/)
    .map(p => p.trim())
    .filter(Boolean);
}

export function parseOwnerDirectory(buffer) {
  const text = buffer.toString('utf8');
  const rows = parse(text, {
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true
  });

  if (rows.length < 2) return { owners: [], byProperty: {}, rowCount: 0 };

  const headerMap = buildHeaderMap(rows[0]);
  const owners = new Map(); // key: ownerId || ownerName
  const byProperty = {};    // key: property code/name (lowercased)

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];

    const ownerName  = pick(row, headerMap, 'owner_name', 'name', 'owner');
    const ownerEmail = pick(row, headerMap, 'owner_email', 'email', 'email_address');
    const ownerId    = pick(row, headerMap, 'owner_id', 'ownerid', 'id');
    const ownerPhone = pick(row, headerMap, 'phone', 'owner_phone', 'phone_number');

    // Properties may be in one column (comma-separated) or split across
    // multiple property-related columns. Pull from the most likely source.
    const propsRaw = pick(
      row,
      headerMap,
      'properties',
      'property',
      'property_code',
      'property_codes',
      'property_name',
      'property_names'
    );
    const props = splitProperties(propsRaw);

    if (!ownerName && !ownerId) continue;

    const key = ownerId || ownerName;
    if (!owners.has(key)) {
      owners.set(key, {
        ownerId,
        ownerName,
        ownerEmail,
        ownerPhone,
        properties: []
      });
    }
    const owner = owners.get(key);

    // Merge contact info if a later row fills missing fields.
    if (!owner.ownerEmail && ownerEmail) owner.ownerEmail = ownerEmail;
    if (!owner.ownerPhone && ownerPhone) owner.ownerPhone = ownerPhone;

    // If this row format is one-row-per-pair, the row may have ONE property
    // in a single column. Otherwise propsRaw was a comma-separated list.
    const propsToAdd = props.length ? props : (propsRaw ? [propsRaw] : []);
    for (const p of propsToAdd) {
      if (!owner.properties.includes(p)) owner.properties.push(p);
      const key2 = p.toLowerCase();
      if (!byProperty[key2]) byProperty[key2] = owner;
    }
  }

  return {
    owners: Array.from(owners.values()),
    byProperty,
    rowCount: rows.length - 1
  };
}

// Lookup helper — case-insensitive, tolerant of trailing whitespace/punctuation.
export function findOwnerForProperty(byProperty, propertyKey) {
  if (!propertyKey) return null;
  const k = String(propertyKey).trim().toLowerCase();
  if (byProperty[k]) return byProperty[k];
  // Try removing trailing apartment/unit suffix that GL reports sometimes append
  const stripped = k.replace(/\s*(unit|apt|#)\s*\S+\s*$/i, '').trim();
  if (stripped !== k && byProperty[stripped]) return byProperty[stripped];
  // Substring fallback for partial matches (e.g., GL says "1234 Main St" and directory has "1234 Main Street")
  for (const dirKey of Object.keys(byProperty)) {
    if (dirKey.startsWith(k) || k.startsWith(dirKey)) return byProperty[dirKey];
  }
  return null;
}
