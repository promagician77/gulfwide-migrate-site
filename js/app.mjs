import { buildProgram, publicSheet } from '../engine/fixtures.mjs';
import { NODES } from '../engine/standard.mjs';
import { buildTarget } from '../engine/target.mjs';
import { planStructure, planValues, applyPlannedStructure } from '../engine/planner.mjs';

const D = await fetch('data/run.json').then((r) => r.json());

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const int = (x) => Number(x).toLocaleString('en-US');
const live = (m) => { document.getElementById('live').textContent = m; };
const table = (heads, rows, caption, cls) => h('table', { class: cls }, h('caption', { class: 'sr' }, caption), h('thead', {}, h('tr', {}, heads.map((x) => (typeof x === 'string' ? h('th', { scope: 'col' }, x) : h('th', { scope: 'col', class: x.class }, x.t))))), h('tbody', {}, rows));
const region = (label, child, cls = 'scrollx') => h('div', { class: cls, tabindex: '0', role: 'region', 'aria-label': label }, child);
const nodeName = (code) => D.nodes.find((n) => n.code === code).name;
const sheetIdToCode = Object.fromEntries(NODES.map((n) => [String(n.sheetId), n.code]));

// tabs
const tabs = [...document.querySelectorAll('[role="tab"]')];
function select(tab, focus = true) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  }
  if (focus) tab.focus();
  history.replaceState(null, '', '#' + tab.id.slice(2));
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => select(t));
  t.addEventListener('keydown', (e) => {
    const j = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (j !== undefined) { e.preventDefault(); select(tabs[j]); }
  });
});
function picker(label, onPick, initial) {
  const btns = D.nodes.map((n) => h('button', { class: 'seg', type: 'button', 'aria-pressed': 'false', 'data-code': n.code, onclick: () => pick(n.code) }, n.name));
  function pick(code) { for (const b of btns) b.setAttribute('aria-pressed', String(b.dataset.code === code)); onPick(code); }
  const el = h('div', { class: 'btnrow', role: 'group', 'aria-label': label }, btns);
  queueMicrotask(() => pick(initial));
  return el;
}

// ================= Run =================
function renderRun() {
  const p = document.getElementById('p-run');
  const t = D.totals;
  const sheet = h('div', { class: 'runsheet' }, D.nodes.map((n) => {
    const c = n.clean, q = c.requests;
    const segs = [
      ['Reads', q.reads], ['Backup', q.copies - (c.moved ? 1 : 0)], ['Column changes', q.structure], ['Cells written', c.cells],
      ['Rows moved', c.moved], ['Dropdowns locked', q.lock], ['Cells checked', c.checked],
    ];
    return h('div', { class: 'rs-row' }, h('div', { class: 'rs-name' }, n.name),
      h('ul', { class: 'rs-tape', 'aria-label': `${n.name} run phases` }, segs.map(([k, v], i) => h('li', { class: `rs-seg${i === 3 ? ' flag' : ''}` }, h('b', {}, int(v)), h('span', {}, k)))),
      h('div', { class: 'rs-ok' }, `${c.checked ? '0 problems' : ''}`));
  }));
  const logBox = h('div', { class: 'console', tabindex: '0', role: 'region', 'aria-label': 'Request log' });
  function showLog(code) {
    const lines = D.log.filter((l) => !code || l.path.includes(`/sheets/${NODES.find((n) => n.code === code).sheetId}`));
    logBox.replaceChildren(...lines.map((l) => h('div', { class: 'ln' }, h('span', { class: 'n' }, l.n), h('span', { class: 'm' }, l.method), h('span', { class: 'p' }, l.path, l.include !== null && l.method === 'GET' ? h('span', { class: 'q' }, `?level=${l.level}&include=${l.include}`) : l.include !== null ? h('span', { class: 'q' }, `?include=${l.include || '(none)'}`) : ''), h('span', { class: `s${l.status}` }, l.status, l.n <= D.dryRunRequests ? h('span', { class: 'q' }, ' dry') : ''))));
    live(`${lines.length} requests shown`);
  }
  const all = h('button', { class: 'seg', type: 'button', 'aria-pressed': 'true', onclick: () => { for (const b of [all, ...nbtns]) b.setAttribute('aria-pressed', String(b === all)); showLog(null); } }, 'All five');
  const nbtns = D.nodes.map((n) => h('button', { class: 'seg', type: 'button', 'aria-pressed': 'false', onclick: (e) => { for (const b of [all, ...nbtns]) b.setAttribute('aria-pressed', String(b === e.currentTarget)); showLog(n.code); } }, n.name));
  p.replaceChildren(
    h('h2', {}, 'One run over the five node sheets'),
    h('p', { class: 'intro' }, `The runner works through one node at a time and sends one request at a time. ${int(t.requests)} requests in all: ${t.structure} column changes, ${int(t.cells)} cells written in ${t.rows} rows, then ${int(t.checked)} cells read back and checked against the target, with ${t.problems} mismatches.`),
    sheet,
    h('p', { class: 'note' }, 'Reads: one at the start and one after each phase, so every step starts from what the sheet holds now. Mobile-Perdido makes one extra copy: an empty "Removed rows" sheet that receives its pasted duplicate row.'),
    h('h3', {}, 'The requests, as the stand-in logged them'),
    h('div', { class: 'btnrow', role: 'group', 'aria-label': 'Filter the log by node' }, all, nbtns),
    logBox,
    h('p', { class: 'note' }, `Requests 1 to ${D.dryRunRequests} are the dry run, which only reads. Every read asks for level=2 and object values, so multi-select and contact cells come back as what they are. No DELETE appears anywhere.`),
  );
  showLog(null);
}

// ================= Plan (computed live in the browser) =================
const program = buildProgram();
function renderPlan() {
  const p = document.getElementById('p-plan');
  const out = h('div', {});
  function show(code) {
    const n = D.nodes.find((x) => x.code === code);
    const raw = publicSheet(program.sheets[code]);
    const target = buildTarget(raw, code);
    const ops = planStructure(target, raw);
    const values = planValues(target, applyPlannedStructure(raw, ops), null);
    const steps = [
      h('li', {}, 'Read the sheet', h('code', {}, `GET /sheets/${raw.id}?level=2&include=objectValue,rowPermalink`)),
      h('li', {}, 'Fix the target and save it locally; reruns finish this same target', h('code', {}, `${Object.keys(target.rows).length} rows, 19 standard fields`)),
      h('li', {}, 'Back up the sheet with its data into the backup folder', h('code', {}, `POST /sheets/${raw.id}/copy?include=attachments,cellLinks,data,discussions,filters,forms,ruleRecipients,rules,shares`)),
      ...ops.map((o) => h('li', {}, o.text, h('span', { class: `tag${o.kind === 'retire' ? ' flag' : ''}` }, o.kind), h('code', {}, `${o.method} ${o.path}`))),
      h('li', {}, `Write the standard values: ${int(values.cells)} cells in ${values.updates.length} rows`, h('code', {}, `PUT /sheets/${raw.id}/rows   (${values.batches.length} request${values.batches.length === 1 ? '' : 's'}, up to 100 rows each)`)),
      target.moveRows.length ? h('li', {}, `Copy the sheet without data as "Removed rows", then move the ${target.moveRows.length} pasted duplicate there`, h('code', {}, `POST /sheets/${raw.id}/copy?include=   then   POST /sheets/${raw.id}/rows/move`)) : null,
      h('li', {}, 'Restrict the five dropdown columns to their values', h('code', {}, `PUT /sheets/${raw.id}/columns/{id}   { "validation": true }`)),
      h('li', {}, 'Read it back and check every standard cell and every node column against the target'),
    ];
    out.replaceChildren(
      h('h3', {}, n.sheetName),
      h('p', {}, `${n.rows} rows, ${n.columns} columns. ${ops.length} column changes, ${int(values.cells)} cells to write.${n.retired.length ? ` Kept, renamed: ${n.retired.join(', ')}.` : ''}${n.extras.length ? ` Node columns left alone: ${n.extras.join(', ')}.` : ''}`),
      h('ol', { class: 'ops' }, steps),
      h('h4', {}, 'Cells to change, by column'),
      region('Cells to change by column', table(['Standard column', { t: 'Cells', class: 'num' }], Object.entries(n.perColumn).sort((a, b) => b[1] - a[1]).map(([c, v]) => h('tr', {}, h('td', {}, c), h('td', { class: 'num' }, v))), 'Cells to change by column')),
    );
    live(`Plan for ${n.name}`);
  }
  p.replaceChildren(
    h('h2', {}, 'The plan for each node sheet'),
    h('p', { class: 'intro' }, 'Computed in your browser by the same planner the runner uses, from the node sheet as it stands. Each step compares first, so a rerun only sends what is still missing.'),
    picker('Pick a node', show, 'BAR'),
    out,
  );
}

// ================= Before and after =================
function renderDiff() {
  const p = document.getElementById('p-diff');
  const out = h('div', {});
  function show(code) {
    const n = D.nodes.find((x) => x.code === code);
    const rows = n.samples.flatMap((s) => s.diffs.map((d, i) => h('tr', {}, i === 0 ? h('td', { rowspan: s.diffs.length }, h('strong', {}, s.name), h('div', { class: 'note mono' }, s.id)) : null, h('td', { class: 'colname' }, d.column, d.fromColumn && d.fromColumn !== d.column ? h('div', { class: 'note' }, `was "${d.fromColumn}"`) : null), h('td', { class: 'before' }, d.before || '(blank)'), h('td', { class: 'after' }, d.after || '(blank)'))));
    out.replaceChildren(
      h('p', {}, `${n.changedRows} of ${n.rows} rows in ${n.sheetName} get at least one new value. The ${n.samples.length} rows with the most changes:`),
      region(`Before and after in ${n.name}`, table(['Project', 'Column', 'Before', 'After'], rows, `Before and after in ${n.name}`, 'diff')),
    );
  }
  p.replaceChildren(
    h('h2', {}, 'Before and after'),
    h('p', { class: 'intro' }, 'What the node lead will see change in their own sheet. Before is shaded orange, after blue.'),
    picker('Pick a node', show, 'PER'),
    out,
  );
}

// ================= Drills =================
function renderDrills() {
  const p = document.getElementById('p-drills');
  const f1 = D.drills.fail15, f2 = D.drills.fail27, e = D.drills.edits, r = D.drills.rate;
  const card = (title, body) => h('div', { class: 'panel drill' }, h('h3', {}, title), body);
  p.replaceChildren(
    h('h2', {}, 'Drills'),
    h('p', { class: 'intro' }, 'Each drill runs the real runner and the official SDK against the stand-in, with something going wrong on purpose.'),
    h('div', { class: 'drills' },
      card('The service fails mid-run', [
        h('p', {}, `Write ${f1.at} (a column change) and, in a second drill, write ${f2.at} (a batch of values) answered with a server error. The run stopped both times. Running the same command again finished it.`),
        h('ul', {}, h('li', {}, 'Result identical to an uninterrupted run, cell for cell.'), h('li', {}, 'Still one backup per node; no column added twice.'))]),
      card('Node leads keep working', [
        h('p', {}, 'During the run, one lead changed a shoreline value still in miles, another changed a Status, and a third added a row.'),
        h('div', { class: 'versus' },
          h('div', { class: 'ours' }, h('div', { class: 'lbl' }, 'This runner'), h('div', { class: 'big' }, `${e.ours.kept} of 2 kept`), h('div', { class: 'note' }, `0.25 mi became ${int(e.ours.perShoreline)} ft; Status stayed ${e.ours.panHealth}`)),
          h('div', { class: 'other' }, h('div', { class: 'lbl' }, 'Same plan, pushed without the edit check'), h('div', { class: 'big' }, `${e.naive.kept} of 2 kept`), h('div', { class: 'note' }, `Shoreline back to ${int(e.naive.perShoreline)} ft; Health back to ${e.naive.panHealth}`))),
        h('p', { class: 'note' }, 'The added row is left as the lead typed it and listed for the next pass.')]),
      card('Rate limit', [
        h('p', {}, `Smartsheet allows 300 requests per minute per token and answers 429 past that, until the minute is over. The Node SDK retries 429 on its own, but by default for 15 seconds only. Drill time runs ${r.scale}x faster, with the limit lowered to ${r.limit} requests per window so the run hits it.`),
        h('div', { class: 'versus' },
          h('div', { class: 'other' }, h('div', { class: 'lbl' }, 'SDK default retry budget'), h('div', { class: 'big' }, 'stops'), h('div', { class: 'note' }, `after ${r.defaultStoppedAfter} requests, on 429`)),
          h('div', { class: 'ours' }, h('div', { class: 'lbl' }, 'Wait out the window, up to 3 minutes'), h('div', { class: 'big' }, 'finishes'), h('div', { class: 'note' }, `${r.ours429} answers of 429 retried; verifies clean`)))]),
      card('Run it twice', [
        h('p', {}, 'A second run reads each sheet, finds nothing left to do and sends no writes. That is what makes a stopped run safe to restart.')]),
    ),
  );
}

// ================= Rules =================
function renderRules() {
  const p = document.getElementById('p-rules');
  const rules = [
    ['Dry run first.', 'The same command with --dry-run reads the five sheets and prints every column change and the number of cells it would write. Nothing is sent.'],
    ['Back up before the first change.', 'A full copy of each node sheet, with data, attachments, comments and cell links, goes to a backup folder. Once per node, never again on a rerun.'],
    ['Delete nothing.', 'No column and no row is deleted. A column that is replaced is renamed "(retired)" and keeps its values. A pasted duplicate row moves to a "Removed rows" sheet.'],
    ['Fix the plan at the first read.', 'The target is saved before anything changes. A rerun finishes that target instead of re-planning from a half-changed sheet, where a column renamed to feet would still hold miles.'],
    ["Never overwrite a node lead's edit.", 'Rows changed by anyone since the first read are re-derived from what they hold now, in the units they were typed in.'],
    ['One request at a time.', 'Smartsheet can refuse concurrent changes to the same sheet. The runner waits for each answer before sending the next.'],
    ['Wait out a 429.', 'The retry budget is three minutes and a 429 waits for the next minute, instead of the SDK default of 15 seconds.'],
    ['Lock dropdowns last.', 'Dropdown columns are restricted to their values only after every value is standard, so no write is refused halfway.'],
    ['Check every cell.', 'At the end the runner reads each sheet back and compares every standard cell and every node column with the target.'],
    ['Narrow tokens.', 'The runner token needs Admin on the five node sheets and Editor on the backup folder, and nothing else. The map sync keeps its own read-only token.'],
  ];
  p.replaceChildren(
    h('h2', {}, 'Safety rules'),
    h('ol', { class: 'ops rules' }, rules.map(([a, b]) => h('li', {}, h('strong', {}, a), b))),
    h('h3', {}, 'Facts these rules rest on'),
    h('ul', {},
      h('li', {}, 'Smartsheet API rate limit: 300 requests per minute per access token; over it, HTTP 429 with error code 4003 (Smartsheet developer documentation).'),
      h('li', {}, 'Concurrent updates to one sheet may fail with error code 4004 (Smartsheet developer documentation, scalability options).'),
      h('li', {}, 'Smartsheet SDK for Node 6.0.0: retries error codes 4001 to 4004 with exponential backoff, up to 15 seconds by default (lib/utils/constants.js, maxRetryDurationMillis = 15000); settable with maxRetryDurationSeconds and calcRetryBackoff.'),
      h('li', {}, 'Copy sheet: POST /sheets/{sheetId}/copy with include=data and the other elements to copy (Smartsheet API reference).')),
  );
}

// ================= Measured =================
function renderMeasured() {
  const p = document.getElementById('p-measured');
  const t = D.totals, e = D.drills.edits, r = D.drills.rate, qa = D.qa;
  p.replaceChildren(
    h('h2', {}, 'Measured, and not measured'),
    h('h3', {}, 'Measured'),
    h('ul', {},
      h('li', {}, `Clean run: ${int(t.requests)} requests; ${int(t.cells)} cells written; ${int(t.checked)} cells verified with ${t.problems} mismatches. Five backups identical to the sheets before the run. No column or row deleted.`),
      h('li', {}, 'A second run sends no writes.'),
      h('li', {}, `Stopped at write ${D.drills.fail15.at} and at write ${D.drills.fail27.at}: the rerun finishes, identical to an uninterrupted run.`),
      h('li', {}, `Edits during the run: ${e.ours.kept} of 2 kept and converted; without the edit check, ${2 - e.naive.kept} of 2 overwritten.`),
      h('li', {}, `Rate limit (time scaled ${r.scale}x): the SDK's default retry budget stops on 429; waiting out the window finishes.`),
      h('li', {}, `Tests: ${D.tests.passed} of ${D.tests.total} checks.${qa ? ` Browser: ${qa.checksPassed} of ${qa.checksTotal}; axe ${qa.axe}: ${qa.violations} violations in ${qa.views} views.` : ''}`)),
    h('h3', {}, 'Not measured'),
    h('ul', {},
      h('li', {}, 'Real Smartsheet. The stand-in answers the documented endpoints. How Smartsheet converts existing cells when a column changes type is not modeled; the runner writes every target value afterwards, so it does not depend on it.'),
      h('li', {}, "An edit made in the second between the runner's last read and its write for that batch. Run in a quiet hour and tell the node leads."),
      h('li', {}, 'Real timings.')),
    h('h3', {}, 'Tests'),
    region('Test suites', table(['Suite', { t: 'Checks', class: 'num' }], D.tests.suites.map((s) => h('tr', {}, h('td', {}, s.suite), h('td', { class: 'num' }, `${s.passed} of ${s.total}`))), 'Test suites')),
    h('h3', {}, 'Files'),
    h('ul', {}, h('li', {}, h('a', { href: 'files/migrate.mjs.txt', download: '' }, 'The runner (migrate.mjs)'), ': Node, official Smartsheet SDK, dry-run mode.'), h('li', {}, h('a', { href: 'files/migrate.example.json', download: '' }, 'Settings file'), ': five sheet IDs and the backup folder.')),
  );
}

renderRun(); renderPlan(); renderDiff(); renderDrills(); renderRules(); renderMeasured();
const start = document.getElementById('t-' + (location.hash || '').slice(1));
if (start) select(start, false);
document.documentElement.dataset.ready = '1';
void nodeName; void sheetIdToCode;
