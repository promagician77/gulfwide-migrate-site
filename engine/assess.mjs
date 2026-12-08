// Assessment: profile a node sheet as it stands, match its columns to the standard fields,
// preview every conversion, and list what needs a person. The same conversion code is used
// by standardize.mjs, so what the assessment promises is exactly what gets applied.
import { STANDARD, STD_BY_KEY, NBS_TYPES, STAGES, HEALTH, FUNDING_SOURCES, TYPE_LABEL } from './standard.mjs';
import { rowsAsObjects, norm } from './sheetio.mjs';
import { classifyLocation } from './geo.mjs';

export const ALIASES = {
  name: ['project name', 'project', 'name'],
  id: ['project id', 'id', 'project #', 'project number'],
  node: ['node'],
  county: ['county or parish', 'county', 'parish'],
  type: ['nbs type', 'type', 'project type', 'solution type'],
  stage: ['stage', 'phase'],
  health: ['health', 'status', 'project status'],
  partner: ['lead partner', 'partner', 'sponsor', 'lead organization'],
  lead: ['node lead', 'lead', 'project manager', 'owner'],
  cost: ['estimated cost', 'est. cost', 'budget', 'cost estimate', 'cost'],
  secured: ['funding secured', 'secured', 'funds secured'],
  sources: ['funding sources', 'funding source', 'funding source(s)'],
  acres: ['acres', 'acreage', 'area (ac)'],
  shoreline: ['shoreline (ft)', 'shoreline ft', 'shoreline (mi)', 'shoreline length'],
  start: ['start date', 'start'],
  end: ['est. completion', 'completion', 'completion date', 'end', 'end date'],
  lat: ['latitude', 'lat'],
  lon: ['longitude', 'long', 'lon'],
  reviewed: ['last reviewed', 'last update', 'last updated', 'reviewed'],
};
const COORD_ALIASES = ['coordinates', 'location', 'lat/long', 'lat, long'];

export const VOCAB = {
  type: {
    'living shoreline': 'Living shoreline', 'living shoreline (hybrid)': 'Living shoreline', 'oyster reef': 'Oyster reef',
    marsh: 'Marsh restoration', 'marsh creation': 'Marsh restoration', 'marsh restoration': 'Marsh restoration', 'ridge restoration': 'Marsh restoration',
    'dune/beach': 'Dune and beach', 'dune and beach': 'Dune and beach', 'barrier island': 'Dune and beach',
    'wetland migration': 'Wetland migration corridor', 'wetland migration corridor': 'Wetland migration corridor',
    'stormwater (green infrastructure)': 'Green stormwater', 'green infrastructure': 'Green stormwater', 'green stormwater': 'Green stormwater',
    conservation: 'Land conservation', 'conservation servitude': 'Land conservation', 'land conservation': 'Land conservation',
  },
  stage: {
    concept: 'Concept', idea: 'Concept', planning: 'Concept',
    design: 'Design and permitting', permitting: 'Design and permitting', 'design/permitting': 'Design and permitting',
    'design & permitting': 'Design and permitting', 'engineering & design': 'Design and permitting', 'design and permitting': 'Design and permitting',
    funded: 'Funded', construction: 'Construction', 'under construction': 'Construction', 'in construction': 'Construction',
    complete: 'Complete', completed: 'Complete', built: 'Complete',
  },
  health: {
    'on track': 'On track', ok: 'On track', green: 'On track',
    'needs attention': 'Needs attention', behind: 'Needs attention', 'behind schedule': 'Needs attention', 'at risk': 'Needs attention', yellow: 'Needs attention',
    stalled: 'Stalled', 'on hold': 'Stalled', red: 'Stalled',
  },
  sources: Object.fromEntries(FUNDING_SOURCES.map((s) => [norm(s), s])),
};
// Mappings a node lead should confirm rather than take on trust.
export const CONFIRM_VALUES = { type: new Set(['ridge restoration']) };

export const ISSUE_INFO = {
  'no-location': { fix: 'manual', label: 'No coordinates', action: 'Node lead adds latitude and longitude. Until then the project is listed, not mapped.' },
  'outside-node': { fix: 'manual', label: 'Location outside the node', action: 'Point lands outside this node. Held off the map until the node lead confirms it.' },
  'outside-area': { fix: 'manual', label: 'Location outside the Gulf', action: 'Point lands outside the study area and no single fix explains it.' },
  swapped: { fix: 'confirm', label: 'Latitude and longitude swapped', action: 'Swapped back automatically; node lead confirms.' },
  'lon-sign': { fix: 'confirm', label: 'Longitude missing its minus sign', action: 'Sign restored automatically; node lead confirms.' },
  'dup-row': { fix: 'confirm', label: 'Row pasted twice', action: 'Identical second row removed; node lead confirms.' },
  'dup-id': { fix: 'confirm', label: 'Project ID used twice', action: 'Later project gets the next free ID; node lead confirms.' },
  'multi-stage': { fix: 'confirm', label: 'Two stages selected', action: 'Latest stage kept; node lead confirms.' },
  'approx-date': { fix: 'confirm', label: 'Season or quarter instead of a date', action: 'Set to the first day of that season or quarter; node lead confirms.' },
  'type-review': { fix: 'confirm', label: 'Type mapped by judgement', action: 'Mapped to the nearest standard type; node lead confirms.' },
  'cost-text': { fix: 'manual', label: 'Cost is text (TBD)', action: 'Left blank in the roll-up until the node lead enters a number.' },
  'secured-gt-cost': { fix: 'manual', label: 'Secured more than estimated cost', action: 'One of the two numbers is out of date. Node lead checks.' },
  'end-before-start': { fix: 'manual', label: 'Completion before start', action: 'Node lead corrects one of the dates.' },
  'needs-footage': { fix: 'manual', label: 'Shoreline footage missing', action: 'Living shorelines and reefs need feet of shoreline. Node lead fills it in.' },
  'unmapped-value': { fix: 'manual', label: 'Value with no standard match', action: 'Node lead picks the standard value.' },
  'missing-required': { fix: 'manual', label: 'Required field blank', action: 'Node lead fills the field.' },
};

// ---------- value parsers ----------
export function parseMoney(v) {
  if (v === null || v === undefined || v === '') return { value: null };
  if (typeof v === 'number') return { value: v };
  const m = String(v).replace(/,/g, '').trim().match(/^\$?\s*(\d+(?:\.\d+)?)\s*([kKmM])?$/);
  if (!m) return { value: null, issue: 'cost-text' };
  const mult = m[2] ? (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1;
  return { value: Math.round(Number(m[1]) * mult), converted: typeof v !== 'number' };
}

const SEASON_MONTH = { winter: 1, spring: 3, summer: 6, fall: 9, autumn: 9 };
export function parseDateish(v) {
  if (v === null || v === undefined || v === '') return { value: null };
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { value: s };
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return { value: `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`, converted: true };
  m = s.match(/^Q([1-4])\s+(\d{4})$/i);
  if (m) return { value: `${m[2]}-${String((Number(m[1]) - 1) * 3 + 1).padStart(2, '0')}-01`, issue: 'approx-date' };
  m = s.match(/^(winter|spring|summer|fall|autumn)\s+(\d{4})$/i);
  if (m) return { value: `${m[2]}-${String(SEASON_MONTH[m[1].toLowerCase()]).padStart(2, '0')}-01`, issue: 'approx-date' };
  return { value: null, issue: 'unmapped-value' };
}

function parseNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

// ---------- column matching ----------
export function matchColumns(sheet) {
  const byField = {};
  let coords = null;
  const extras = [];
  for (const col of sheet.columns) {
    const t = norm(col.title);
    const key = Object.keys(ALIASES).find((k) => ALIASES[k].includes(t) && !byField[k]);
    if (key) byField[key] = col;
    else if (COORD_ALIASES.includes(t) && !coords) coords = col;
    else extras.push(col);
  }
  return { byField, coords, extras };
}

// Convert one raw row (object keyed by column title) to a standard record.
export function convertRow(row, match, node) {
  const issues = [];
  const get = (k) => (match.byField[k] ? row[match.byField[k].title] : null);
  const rec = { node: node.name };
  rec.name = get('name') === null ? null : String(get('name')).trim();
  rec.id = get('id') === null ? null : String(get('id')).trim();
  rec.county = get('county');
  for (const k of ['type', 'stage', 'health']) {
    let v = get(k);
    if (Array.isArray(v)) {
      if (v.length > 1 && k === 'stage') issues.push('multi-stage');
      v = k === 'stage' ? v.map((x) => VOCAB.stage[norm(x)]).filter(Boolean).sort((a, b) => STAGES.indexOf(b) - STAGES.indexOf(a))[0] || v[0] : v[0];
    }
    if (v === null || v === undefined) { rec[k] = null; continue; }
    const mapped = VOCAB[k][norm(v)];
    if (!mapped) { rec[k] = null; issues.push('unmapped-value'); continue; }
    if (CONFIRM_VALUES[k] && CONFIRM_VALUES[k].has(norm(v))) issues.push('type-review');
    rec[k] = mapped;
  }
  rec.partner = get('partner');
  const lead = get('lead');
  rec.lead = lead === null ? null : typeof lead === 'object' ? lead : { email: null, name: String(lead) };
  const cost = parseMoney(get('cost'));
  rec.cost = cost.value; if (cost.issue) issues.push(cost.issue);
  const sec = parseMoney(get('secured'));
  rec.secured = sec.value; if (sec.issue) issues.push(sec.issue);
  let src = get('sources');
  if (src !== null && !Array.isArray(src)) src = String(src).split(',').map((s) => s.trim()).filter(Boolean);
  rec.sources = src ? src.map((s) => VOCAB.sources[norm(s)] || null) : [];
  if (rec.sources.includes(null)) { issues.push('unmapped-value'); rec.sources = rec.sources.filter(Boolean); }
  rec.acres = parseNumber(get('acres'));
  const shoreCol = match.byField.shoreline;
  let shore = parseNumber(get('shoreline'));
  if (shore !== null && shoreCol && /\(mi\)/i.test(shoreCol.title)) shore = Math.round(shore * 5280);
  rec.shoreline = shore;
  for (const [k, field] of [['start', 'start'], ['end', 'end'], ['reviewed', 'reviewed']]) {
    const d = parseDateish(get(field));
    rec[k] = d.value; if (d.issue) issues.push(d.issue);
  }
  let lat = parseNumber(get('lat')), lon = parseNumber(get('lon'));
  if (match.coords && row[match.coords.title]) {
    const parts = String(row[match.coords.title]).split(/[,;\s]+/).filter(Boolean).map(Number);
    if (parts.length === 2 && parts.every(Number.isFinite)) [lat, lon] = parts;
  }
  const loc = classifyLocation(lat, lon, node);
  if (loc.status !== 'ok') issues.push(loc.status);
  rec.lat = loc.lat; rec.lon = loc.lon; rec.locationStatus = loc.status;
  rec.permalink = row._permalink;
  rec.rowId = row._rowId;
  rec.rowNumber = row._rowNumber;
  // cross-field checks
  if (rec.cost !== null && rec.secured !== null && rec.secured > rec.cost) issues.push('secured-gt-cost');
  if (rec.start && rec.end && rec.end < rec.start) issues.push('end-before-start');
  if ((rec.type === 'Living shoreline' || rec.type === 'Oyster reef') && rec.shoreline === null) issues.push('needs-footage');
  for (const k of ['name', 'type', 'stage', 'health']) if (rec[k] === null && !issues.includes('unmapped-value')) issues.push('missing-required');
  return { rec, issues: [...new Set(issues)] };
}

function cellsFilled(rows, title) { return rows.filter((r) => r[title] !== null && r[title] !== undefined && !(Array.isArray(r[title]) && !r[title].length)).length; }

// ---------- the assessment ----------
export function assessSheet(sheet, node) {
  const rows = rowsAsObjects(sheet);
  const match = matchColumns(sheet);
  const columns = [];
  const steps = [];
  const add = (step) => steps.push({ n: steps.length + 1, ...step });

  for (const f of STANDARD) {
    const col = match.byField[f.key];
    if (!col) continue;
    const actions = [];
    if (col.title !== f.title) actions.push({ kind: 'rename', from: col.title, to: f.title });
    const typeDiffers = col.type !== f.type || (col.symbol && f.type === 'PICKLIST');
    if (typeDiffers) actions.push({ kind: 'retype', from: col.symbol ? `${TYPE_LABEL[col.type]} with ${col.symbol} symbols` : TYPE_LABEL[col.type], to: TYPE_LABEL[f.type] });
    const filled = cellsFilled(rows, col.title);
    const distinct = [...new Set(rows.map((r) => r[col.title]).filter((v) => v !== null).flatMap((v) => (Array.isArray(v) ? v : [typeof v === 'object' ? v.name : v])).map(String))];
    if (['type', 'stage', 'health'].includes(f.key)) {
      const pairs = distinct.map((v) => [v, VOCAB[f.key][norm(v)] || null]);
      const changed = pairs.filter(([a, b]) => a !== b);
      if (changed.length) actions.push({ kind: 'vocab', pairs: changed, spellings: distinct.length, into: new Set(pairs.map((p) => p[1]).filter(Boolean)).size });
    }
    if (f.key === 'cost' || f.key === 'secured') {
      const textual = rows.filter((r) => typeof r[col.title] === 'string').length;
      if (textual) actions.push({ kind: 'convert', what: 'money text to whole dollars', cells: textual });
    }
    if (f.key === 'shoreline' && /\(mi\)/i.test(col.title)) actions.push({ kind: 'convert', what: 'miles to feet (x 5,280)', cells: filled });
    if (['start', 'end', 'reviewed'].includes(f.key) && col.type !== 'DATE') actions.push({ kind: 'convert', what: 'text to dates', cells: filled });
    if (f.key === 'sources' && col.type !== 'MULTI_PICKLIST') actions.push({ kind: 'convert', what: col.type === 'PICKLIST' ? 'single choice to multi-select (no values change)' : 'comma-separated text to multi-select', cells: filled });
    if (f.key === 'lead' && col.type !== 'CONTACT_LIST') actions.push({ kind: 'convert', what: 'names to contacts (pick each person once)', cells: filled, distinct: distinct.length });
    columns.push({ field: f.key, standard: f.title, title: col.title, type: col.type, symbol: col.symbol || null, filled, rows: rows.length, distinct: distinct.slice(0, 12), actions, asIs: actions.length === 0 });
  }
  const missing = STANDARD.filter((f) => !match.byField[f.key] && !(match.coords && (f.key === 'lat' || f.key === 'lon')));
  const splitFrom = match.coords ? { title: match.coords.title, filled: cellsFilled(rows, match.coords.title) } : null;

  // row-level preview
  const converted = rows.map((r) => ({ row: r, ...convertRow(r, match, node) }));
  // duplicates
  const sig = (r) => JSON.stringify(sheet.columns.map((c) => r[c.title]));
  const seenSig = new Map(), seenId = new Map();
  for (const c of converted) {
    const s = sig(c.row);
    if (seenSig.has(s)) { c.issues = ['dup-row']; c.dupOf = seenSig.get(s); continue; }
    seenSig.set(s, c.row._rowNumber);
    if (c.rec.id) {
      if (seenId.has(c.rec.id)) { c.issues.push('dup-id'); c.dupOf = seenId.get(c.rec.id); }
      else seenId.set(c.rec.id, c.row._rowNumber);
    }
  }
  const issues = [];
  for (const c of converted) for (const kind of c.issues) {
    issues.push({ kind, rowNumber: c.row._rowNumber, rowId: c.row._rowId, projectId: c.rec.id, name: c.rec.name, fix: ISSUE_INFO[kind].fix, dupOf: c.dupOf || null });
  }

  // the change list, in the order a person would apply it
  for (const c of columns) for (const a of c.actions) {
    if (a.kind === 'rename') add({ auto: true, text: `Rename "${a.from}" to "${a.to}".`, cells: 0 });
  }
  if (splitFrom) add({ auto: true, text: `Split "${splitFrom.title}" into Latitude and Longitude (decimal degrees).`, cells: splitFrom.filled });
  for (const f of missing) {
    if (f.key === 'node') add({ auto: true, text: `Add "Node" (dropdown) and set every row to ${node.name}.`, cells: rows.length });
    else if (f.key === 'id') add({ auto: true, text: `Add "Project ID" and number the rows ${node.code}-001 to ${node.code}-${String(rows.length).padStart(3, '0')} in sheet order.`, cells: rows.length });
    else add({ auto: false, text: `Add "${f.title}" (${TYPE_LABEL[f.type]}). It starts blank${f.required ? '; the node lead fills it on the first review' : ''}.`, cells: 0 });
  }
  for (const c of columns) for (const a of c.actions) {
    if (a.kind === 'retype') add({ auto: true, text: `Change "${c.standard}" from ${a.from} to ${a.to}${STD_BY_KEY[c.field].options ? ' with the standard values' : ''}.`, cells: c.filled });
    if (a.kind === 'vocab') add({ auto: true, text: `Map ${a.spellings} spellings in "${c.standard}" to ${a.into} standard values (${a.pairs.slice(0, 3).map(([x, y]) => `${x} -> ${y || '?'}`).join('; ')}${a.pairs.length > 3 ? '; ...' : ''}).`, cells: c.filled });
    if (a.kind === 'convert') add({ auto: c.field !== 'lead', text: `Convert "${c.standard}": ${a.what}.`, cells: a.cells });
  }
  const confirm = issues.filter((i) => i.fix === 'confirm');
  const manual = issues.filter((i) => i.fix === 'manual');
  const extras = match.extras.map((c) => ({ title: c.title, type: c.type, filled: cellsFilled(rows, c.title) }));

  return {
    node: node.code, nodeName: node.name, sheetName: sheet.name, rows: rows.length, columnsInSheet: sheet.columns.length,
    columns, missing: missing.map((f) => f.title), splitFrom, extras, issues, steps,
    summary: {
      standardFields: STANDARD.length,
      asIs: columns.filter((c) => c.asIs).length,
      present: columns.length + (splitFrom ? 2 : 0),
      missing: missing.length,
      autoSteps: steps.filter((s) => s.auto).length,
      personSteps: steps.filter((s) => !s.auto).length,
      confirmRows: new Set(confirm.map((i) => i.rowId)).size,
      manualRows: new Set(manual.map((i) => i.rowId)).size,
      issueCount: issues.length,
    },
    converted,
  };
}
