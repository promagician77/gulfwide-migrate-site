// Apply the change list: returns the node sheet as it looks after standardization, in the
// same API shape, plus a log of every row-level fix the node lead should confirm.
// Node-specific extra columns stay on the sheet, after the standard ones.
import { STANDARD, NODES } from './standard.mjs';

const DIRECTORY = Object.fromEntries(NODES.map((n) => [n.lead.name.toLowerCase(), n.lead]));
const mdy = (iso) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(2, 4)}`;

function cellFor(field, v) {
  if (v === null || v === undefined || (Array.isArray(v) && !v.length)) return null;
  switch (field.type) {
    case 'DATE': return { value: v, displayValue: mdy(v) };
    case 'CONTACT_LIST': return { value: v.email, displayValue: v.name, objectValue: { objectType: 'CONTACT', email: v.email, name: v.name } };
    case 'MULTI_PICKLIST': return { value: v.join(', '), displayValue: v.join(', '), objectValue: { objectType: 'MULTI_PICKLIST', values: v } };
    default:
      if (typeof v === 'number') return { value: v, displayValue: field.unit === 'USD' ? '$' + v.toLocaleString('en-US') : String(v) };
      return { value: String(v), displayValue: String(v) };
  }
}

export function standardizeSheet(sheet, assessment, node) {
  const nodeIndex = NODES.findIndex((n) => n.code === node.code);
  const matchByField = Object.fromEntries(assessment.columns.map((c) => [c.field, sheet.columns.find((x) => x.title === c.title)]));
  let nextCol = 7100000000000000 + (nodeIndex + 1) * 1000;
  const columns = STANDARD.map((f, i) => ({
    id: matchByField[f.key] ? matchByField[f.key].id : nextCol++,
    version: f.type === 'MULTI_PICKLIST' ? 2 : 0, index: i, title: f.title, type: f.type,
    ...(f.primary ? { primary: true } : {}), ...(f.options ? { options: f.options } : {}), validation: !!f.options, width: 150,
  }));
  const extraCols = assessment.extras.map((e, j) => ({ ...sheet.columns.find((c) => c.title === e.title), index: STANDARD.length + j }));
  const allCols = [...columns, ...extraCols];

  const log = [];
  const kept = assessment.converted.filter((c) => {
    if (c.issues.includes('dup-row')) { log.push({ kind: 'dup-row', rowNumber: c.row._rowNumber, text: `Removed row ${c.row._rowNumber}: identical to row ${c.dupOf}.` }); return false; }
    return true;
  });
  // IDs: number missing ones in sheet order, give reused IDs the next free number
  const used = new Set();
  let maxN = 0;
  for (const c of kept) if (c.rec.id && !c.issues.includes('dup-id')) { used.add(c.rec.id); maxN = Math.max(maxN, Number(c.rec.id.split('-')[1]) || 0); }
  kept.forEach((c, i) => {
    if (!c.rec.id) { c.rec.id = `${node.code}-${String(i + 1).padStart(3, '0')}`; }
    else if (c.issues.includes('dup-id')) {
      const old = c.rec.id; maxN += 1; c.rec.id = `${node.code}-${String(maxN).padStart(3, '0')}`;
      log.push({ kind: 'dup-id', rowNumber: c.row._rowNumber, text: `Row ${c.row._rowNumber} reused ${old}; now ${c.rec.id}.` });
    }
  });
  const rows = kept.map((c, i) => {
    const rec = { ...c.rec };
    if (rec.lead && !rec.lead.email) rec.lead = DIRECTORY[rec.lead.name.toLowerCase()] || rec.lead;
    if (c.issues.includes('swapped')) log.push({ kind: 'swapped', rowNumber: c.row._rowNumber, text: `${rec.id}: latitude and longitude swapped back to ${rec.lat}, ${rec.lon}.` });
    if (c.issues.includes('lon-sign')) log.push({ kind: 'lon-sign', rowNumber: c.row._rowNumber, text: `${rec.id}: longitude set to ${rec.lon}.` });
    if (c.issues.includes('multi-stage')) log.push({ kind: 'multi-stage', rowNumber: c.row._rowNumber, text: `${rec.id}: two stages selected; kept ${rec.stage}.` });
    if (c.issues.includes('approx-date')) log.push({ kind: 'approx-date', rowNumber: c.row._rowNumber, text: `${rec.id}: start set to ${rec.start} from a season or quarter.` });
    if (c.issues.includes('type-review')) log.push({ kind: 'type-review', rowNumber: c.row._rowNumber, text: `${rec.id}: type mapped to ${rec.type}.` });
    const values = { ...rec, sources: rec.sources };
    const cells = [];
    STANDARD.forEach((f, ci) => {
      const cell = cellFor(f, values[f.key]);
      if (cell) cells.push({ columnId: columns[ci].id, ...cell });
    });
    for (const ec of extraCols) {
      const orig = sheet.rows.find((r) => r.id === c.row._rowId).cells.find((x) => x.columnId === ec.id);
      if (orig) cells.push({ ...orig });
    }
    return { id: c.row._rowId, rowNumber: i + 1, expanded: true, createdAt: '2025-03-03T15:00:00Z', modifiedAt: '2026-12-07T15:00:00Z', permalink: c.row._permalink, cells };
  });
  return {
    sheet: { ...sheet, version: sheet.version + 1, totalRowCount: rows.length, columns: allCols, rows: rows.map(({ ...r }) => r) },
    log,
  };
}
