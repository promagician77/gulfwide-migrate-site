// The target for one node sheet, fixed at the first read: what every standard cell must hold
// when the run is done, which columns are renamed, added, retyped or retired, and which pasted
// rows move out. Reruns finish this same target; they never re-plan from a half-changed sheet.
import { STANDARD, nodeByCode } from './standard.mjs';
import { assessSheet, matchColumns, convertRow } from './assess.mjs';
import { standardizeSheet } from './standardize.mjs';
import { rowsAsObjects, cellValue } from './sheetio.mjs';

export const RETIRED_SUFFIX = ' (retired)';

export function buildTarget(snapshot, code) {
  const node = nodeByCode[code];
  const a = assessSheet(snapshot, node);
  const { sheet: std, log } = standardizeSheet(snapshot, a, node);
  const byTitle = Object.fromEntries(snapshot.columns.map((c) => [c.title, c]));
  const columns = STANDARD.map((f) => {
    const m = a.columns.find((c) => c.field === f.key);
    const from = m ? byTitle[m.title] : null;
    return { key: f.key, title: f.title, type: f.type, options: f.options || null, primary: !!f.primary, fromColumnId: from ? from.id : null, fromTitle: from ? from.title : null, fromType: from ? from.type : null };
  });
  const retired = a.splitFrom ? [{ columnId: byTitle[a.splitFrom.title].id, title: a.splitFrom.title, newTitle: a.splitFrom.title + RETIRED_SUFFIX }] : [];
  const extras = a.extras.map((e) => ({ columnId: byTitle[e.title].id, title: e.title }));
  const rows = {};
  for (const r of rowsAsObjects(std)) {
    const v = {};
    for (const f of STANDARD) v[f.key] = r[f.title];
    rows[r._rowId] = v;
  }
  const moveRows = a.issues.filter((i) => i.kind === 'dup-row').map((i) => i.rowId);
  return {
    code, sheetId: snapshot.id, sheetName: snapshot.name, snapshotModifiedAt: snapshot.modifiedAt || null,
    columns, retired, extras, rows, moveRows, log,
    snapshotColumns: snapshot.columns.map(({ id, title, type, primary }) => ({ id, title, type, primary: !!primary })),
    rowIds: snapshot.rows.map((r) => r.id),
    extraValues: Object.fromEntries(snapshot.rows.map((r) => [r.id, Object.fromEntries([...extras, ...retired].map((e) => {
      const cell = r.cells.find((c) => c.columnId === e.columnId);
      return [e.columnId, cell ? cell.displayValue ?? cell.value ?? null : null];
    }))])),
    sourceIds: Object.fromEntries(snapshot.rows.map((r) => {
      const idCol = columns.find((c) => c.key === 'id');
      const cell = idCol.fromColumnId ? r.cells.find((c) => c.columnId === idCol.fromColumnId) : null;
      return [r.id, cell ? String(cell.value) : null];
    })),
  };
}

// Re-derive one row from the values it holds now, after someone else edited it mid-run.
// semantics 'original': the edit was made against the sheet as it was (e.g. Shoreline in miles).
// semantics 'target': the edit was made against the standardized columns.
export function rederiveRow(target, currentSheet, rowId, semantics) {
  const node = nodeByCode[target.code];
  const row = currentSheet.rows.find((r) => r.id === rowId);
  const cols = semantics === 'original' ? target.snapshotColumns : currentSheet.columns;
  const fakeSheet = { columns: cols };
  const match = matchColumns(fakeSheet);
  const obj = { _rowId: row.id, _rowNumber: row.rowNumber, _permalink: row.permalink || null };
  for (const c of cols) {
    const cell = row.cells.find((x) => x.columnId === c.id);
    obj[c.title] = cell ? cellValue(cell, c) : null;
  }
  const { rec } = convertRow(obj, match, node);
  const v = {};
  for (const f of STANDARD) v[f.key] = rec[f.key];
  v.node = node.name;
  // keep an ID the target reassigned (a reused ID) unless the editor changed the ID itself
  const planned = target.rows[rowId];
  if (planned && (v.id === target.sourceIds[rowId] || !v.id)) v.id = planned.id;
  if (planned && v.lead && !v.lead.email && planned.lead) v.lead = planned.lead;
  return v;
}
