// Plans the API calls that take a node sheet from what it holds now to its fixed target.
// Every step compares first, so a rerun only sends what is still missing.
import { STANDARD } from './standard.mjs';
import { cellValue } from './sheetio.mjs';
import { rederiveRow } from './target.mjs';

export const BATCH_ROWS = 100;

export function normVal(v) {
  if (v === null || v === undefined || v === '') return null;
  if (Array.isArray(v)) return v.length ? JSON.stringify([...v].map(String).sort()) : null;
  if (typeof v === 'object') return String(v.email || v.name || '').toLowerCase() || null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  return s === '' ? null : s;
}

const sameOptions = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

// Structure: retire, rename, add, retype. Returns ops in the order they must run.
export function planStructure(target, current) {
  const ops = [];
  const byId = Object.fromEntries(current.columns.map((c) => [c.id, c]));
  const titleTaken = (title, exceptId) => current.columns.some((c) => c.title === title && c.id !== exceptId);
  for (const r of target.retired) {
    const c = byId[r.columnId];
    if (c && c.title !== r.newTitle) ops.push({ kind: 'retire', method: 'PUT', path: `/sheets/${target.sheetId}/columns/${c.id}`, body: { title: r.newTitle }, text: `Rename "${c.title}" to "${r.newTitle}" and keep its values` });
  }
  for (const t of target.columns) {
    if (!t.fromColumnId) continue;
    const c = byId[t.fromColumnId];
    if (!c) throw new Error(`${target.code}: column "${t.fromTitle}" (${t.fromColumnId}) is gone; stop and ask the node lead`);
    if (c.title !== t.title) {
      if (titleTaken(t.title, c.id)) throw new Error(`${target.code}: another column is already called "${t.title}"`);
      ops.push({ kind: 'rename', method: 'PUT', path: `/sheets/${target.sheetId}/columns/${c.id}`, body: { title: t.title }, text: `Rename "${c.title}" to "${t.title}"` });
    }
  }
  const adds = target.columns.filter((t) => !t.fromColumnId && !current.columns.some((c) => c.title === t.title));
  if (adds.length) {
    ops.push({ kind: 'add', method: 'POST', path: `/sheets/${target.sheetId}/columns`, body: adds.map((t, i) => ({ title: t.title, type: t.type, index: current.columns.length + i, ...(t.options ? { options: t.options } : {}) })), text: `Add ${adds.map((t) => `"${t.title}"`).join(', ')}` });
  }
  for (const t of target.columns) {
    const c = t.fromColumnId ? byId[t.fromColumnId] : current.columns.find((x) => x.title === t.title);
    if (!c) continue; // added above; created with the right type
    const needsType = c.type !== t.type;
    const needsOptions = t.options && !sameOptions(c.options, t.options);
    const hasSymbol = !!c.symbol;
    if (needsType || needsOptions || hasSymbol) {
      ops.push({ kind: 'retype', method: 'PUT', path: `/sheets/${target.sheetId}/columns/${c.id}`, body: { type: t.type, ...(t.options ? { options: t.options } : {}), ...(hasSymbol ? { symbol: null } : {}) }, text: `Set "${t.title}" to ${t.type}${t.options ? ` with ${t.options.length} standard values` : ''}${hasSymbol ? ', no symbols' : ''}` });
    }
  }
  return ops;
}

// The cell to send for a value of a given standard type.
export function cellFor(columnId, type, v) {
  if (v === null || v === undefined || (Array.isArray(v) && !v.length)) return { columnId, value: '' };
  if (type === 'MULTI_PICKLIST') return { columnId, objectValue: { objectType: 'MULTI_PICKLIST', values: v } };
  if (type === 'CONTACT_LIST') return v.email ? { columnId, objectValue: { objectType: 'CONTACT', email: v.email, name: v.name } } : { columnId, value: v.name };
  return { columnId, value: v };
}

// Values: compare every standard cell with the target. Rows edited by someone else since the
// snapshot are re-derived from what they hold now, so their edit is kept and converted.
export function planValues(target, current, structureDoneAt) {
  const colByTitle = Object.fromEntries(current.columns.map((c) => [c.title, c]));
  const missing = STANDARD.filter((f) => !colByTitle[f.title]);
  if (missing.length) throw new Error(`${target.code}: standard columns missing before values: ${missing.map((f) => f.title).join(', ')}`);
  const updates = [];
  const rederived = [];
  const added = [];
  const expected = {};
  for (const row of current.rows) {
    if (!(row.id in target.rows)) { if (!target.moveRows.includes(row.id)) added.push(row.id); continue; }
    let want = target.rows[row.id];
    if (target.snapshotModifiedAt && row.modifiedAt && row.modifiedAt > target.snapshotModifiedAt) {
      const semantics = structureDoneAt && row.modifiedAt > structureDoneAt ? 'target' : 'original';
      want = rederiveRow(target, current, row.id, semantics);
      if (JSON.stringify(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, normVal(v)]))) !== JSON.stringify(Object.fromEntries(Object.entries(target.rows[row.id]).map(([k, v]) => [k, normVal(v)])))) {
        rederived.push({ rowId: row.id, semantics });
      }
    }
    expected[row.id] = want;
    const cells = [];
    for (const f of STANDARD) {
      const col = colByTitle[f.title];
      const cell = row.cells.find((c) => c.columnId === col.id);
      const now = cell ? cellValue(cell, col) : null;
      if (normVal(now) !== normVal(want[f.key]) || (cell && f.type === 'MULTI_PICKLIST' && now && !cell.objectValue)) {
        if (normVal(now) === null && normVal(want[f.key]) === null) continue;
        cells.push(cellFor(col.id, f.type, want[f.key]));
      }
    }
    if (cells.length) updates.push({ id: row.id, cells });
  }
  const batches = [];
  for (let i = 0; i < updates.length; i += BATCH_ROWS) batches.push(updates.slice(i, i + BATCH_ROWS));
  return { batches, updates, rederived, added, expected, cells: updates.reduce((s, u) => s + u.cells.length, 0) };
}

// The last structural step: once every value is standard, restrict dropdowns to their values.
export function planLock(target, current) {
  const ops = [];
  for (const t of target.columns) {
    if (!t.options) continue;
    const c = current.columns.find((x) => x.title === t.title);
    if (c && !c.validation) ops.push({ kind: 'lock', method: 'PUT', path: `/sheets/${target.sheetId}/columns/${c.id}`, body: { validation: true }, text: `Restrict "${t.title}" to its dropdown values` });
  }
  return ops;
}

// Check the finished sheet against the target, cell by cell.
export function verify(target, finalSheet, expected) {
  const colByTitle = Object.fromEntries(finalSheet.columns.map((c) => [c.title, c]));
  const problems = [];
  let checked = 0;
  for (const rowId of target.rowIds) {
    const row = finalSheet.rows.find((r) => r.id === rowId);
    if (target.moveRows.includes(rowId)) { if (row) problems.push({ rowId, text: 'pasted row still in the sheet' }); continue; }
    if (!row) { problems.push({ rowId, text: 'row missing' }); continue; }
    const want = expected[rowId] || target.rows[rowId];
    for (const f of STANDARD) {
      const col = colByTitle[f.title];
      if (!col || col.type !== f.type) { problems.push({ rowId, text: `column ${f.title} wrong` }); continue; }
      const cell = row.cells.find((c) => c.columnId === col.id);
      checked++;
      if (normVal(cell ? cellValue(cell, col) : null) !== normVal(want[f.key])) problems.push({ rowId, text: `${f.title}: ${JSON.stringify(cell && cellValue(cell, col))} vs ${JSON.stringify(want[f.key])}` });
    }
    for (const e of [...target.extras, ...target.retired]) {
      const cell = row.cells.find((c) => c.columnId === e.columnId);
      checked++;
      const now = cell ? cell.displayValue ?? cell.value ?? null : null;
      if (String(now) !== String(target.extraValues[rowId][e.columnId])) problems.push({ rowId, text: `node column ${e.title} changed` });
    }
  }
  const locked = target.columns.filter((t) => t.options).every((t) => colByTitle[t.title] && colByTitle[t.title].validation);
  return { checked, problems, locked };
}

// For a dry run or a preview: what the columns would look like after the structure steps.
export function applyPlannedStructure(sheet, ops) {
  const s = JSON.parse(JSON.stringify(sheet));
  for (const op of ops) {
    if (op.method === 'PUT') {
      const c = s.columns.find((x) => String(x.id) === op.path.split('/').pop());
      Object.assign(c, op.body);
    } else for (const add of op.body) s.columns.push({ id: -1 - s.columns.length, ...add });
  }
  return s;
}
