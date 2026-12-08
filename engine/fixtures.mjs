// Builds the fictional program: one "true" project list, then five node sheets in the
// shape the Smartsheet API returns from GET /sheets/{id}, each grown its own way.
// The planted problems are recorded separately so the tests can check the assessment
// finds every one of them without being told where they are.
import { makeRng, addDays, addMonths } from './rng.mjs';
import { NODES, NOW, NBS_TYPES, STAGES, HEALTH, FUNDING_SOURCES } from './standard.mjs';

export const SEED = 20261207;
const COUNTS = { CBD: 36, BAR: 27, MSS: 29, PER: 34, PAN: 62 };

const PLACE_COUNTY = {
  'Nueces Bay': 'Nueces', 'Indian Point': 'San Patricio', Portland: 'San Patricio', Ingleside: 'San Patricio',
  'Port Aransas': 'Nueces', 'Oso Bay': 'Nueces', Rockport: 'Aransas', 'Shamrock Cove': 'Nueces', 'Ward Island': 'Nueces',
  'Grand Isle': 'Jefferson', Lafitte: 'Jefferson', 'Myrtle Grove': 'Plaquemines', 'Bayou Dupont': 'Plaquemines',
  'Port Fourchon': 'Lafourche', 'Barataria Bay': 'Jefferson', 'Bayou Rigaud': 'Jefferson', 'Lake Salvador': 'Jefferson',
  'Bay St. Louis': 'Hancock', 'Pass Christian': 'Harrison', Gulfport: 'Harrison', 'Biloxi Back Bay': 'Harrison',
  'Ocean Springs': 'Jackson', Gautier: 'Jackson', Pascagoula: 'Jackson', 'Long Beach': 'Harrison',
  'Perdido Bay': 'Baldwin', 'Orange Beach': 'Baldwin', 'Big Lagoon': 'Escambia', 'Bon Secour': 'Baldwin',
  Lillian: 'Baldwin', 'Gulf Shores': 'Baldwin', 'Innerarity Point': 'Escambia', 'Soldier Creek': 'Baldwin',
  'St. Andrew Bay': 'Bay', 'Lynn Haven': 'Bay', 'Mexico Beach': 'Bay', 'Port St. Joe': 'Gulf', 'St. Joseph Bay': 'Gulf',
  Apalachicola: 'Franklin', Eastpoint: 'Franklin', Carrabelle: 'Franklin', Callaway: 'Bay', 'Indian Pass': 'Gulf', 'West Bay': 'Bay',
};

const TYPE_NOUN = {
  'Living shoreline': 'living shoreline', 'Oyster reef': 'oyster reef', 'Marsh restoration': 'marsh restoration',
  'Dune and beach': 'dune restoration', 'Wetland migration corridor': 'wetland migration corridor',
  'Green stormwater': 'green stormwater retrofit', 'Land conservation': 'conservation acquisition',
};

const TYPE_WEIGHTS = {
  CBD: [['Living shoreline', 3], ['Oyster reef', 3], ['Dune and beach', 3], ['Marsh restoration', 2], ['Green stormwater', 1], ['Land conservation', 1], ['Wetland migration corridor', 1]],
  BAR: [['Marsh restoration', 6], ['Living shoreline', 2], ['Oyster reef', 2], ['Dune and beach', 1], ['Land conservation', 1], ['Green stormwater', 1]],
  MSS: [['Oyster reef', 3], ['Living shoreline', 3], ['Marsh restoration', 2], ['Green stormwater', 2], ['Land conservation', 1], ['Wetland migration corridor', 1]],
  PER: [['Living shoreline', 4], ['Land conservation', 2], ['Marsh restoration', 2], ['Green stormwater', 2], ['Dune and beach', 1], ['Oyster reef', 1], ['Wetland migration corridor', 1]],
  PAN: [['Living shoreline', 5], ['Green stormwater', 3], ['Wetland migration corridor', 2], ['Land conservation', 2], ['Oyster reef', 2], ['Marsh restoration', 2], ['Dune and beach', 2]],
};

const INLAND = new Set(['Green stormwater', 'Land conservation', 'Wetland migration corridor']);

function round(x, step) { return Math.round(x / step) * step; }
function r4(x) { return Math.round(x * 10000) / 10000; }

export function canonicalProjects(seed = SEED) {
  const rng = makeRng(seed);
  const out = [];
  for (const node of NODES) {
    const used = new Map();
    for (let i = 0; i < COUNTS[node.code]; i++) {
      const [place, plat, plon] = rng.pick(node.places);
      const type = rng.weighted(TYPE_WEIGHTS[node.code]);
      let name = `${place} ${TYPE_NOUN[type]}`;
      const n = (used.get(name) || 0) + 1; used.set(name, n);
      if (n > 1) name += ` ${['', '', 'II', 'III', 'IV', 'V', 'VI'][n] || n}`;
      const inland = INLAND.has(type);
      let lat = plat + rng.between(-0.018, 0.018) + (inland ? rng.between(0.01, 0.045) : 0);
      let lon = plon + rng.between(-0.025, 0.025);
      const b = node.bbox;
      lat = Math.min(b.latMax - 0.01, Math.max(b.latMin + 0.01, lat));
      lon = Math.min(b.lonMax - 0.01, Math.max(b.lonMin + 0.01, lon));
      const stage = rng.weighted([['Concept', 22], ['Design and permitting', 26], ['Funded', 16], ['Construction', 14], ['Complete', 22]]);
      const health = stage === 'Complete' ? 'On track' : rng.weighted([['On track', 66], ['Needs attention', 23], ['Stalled', 11]]);
      const costBase = { 'Living shoreline': [180e3, 2.4e6], 'Oyster reef': [150e3, 1.6e6], 'Marsh restoration': [600e3, 9e6], 'Dune and beach': [250e3, 3e6], 'Wetland migration corridor': [400e3, 4e6], 'Green stormwater': [90e3, 900e3], 'Land conservation': [300e3, 6e6] }[type];
      const cost = round(Math.exp(rng.between(Math.log(costBase[0]), Math.log(costBase[1]))), 1000);
      const frac = { Concept: rng.between(0, 0.15), 'Design and permitting': rng.between(0.1, 0.55), Funded: rng.between(0.85, 1), Construction: rng.between(0.92, 1), Complete: 1 }[stage];
      const secured = stage === 'Concept' && rng.next() < 0.5 ? 0 : round(cost * frac, 1000);
      const nSrc = stage === 'Concept' && secured === 0 ? 0 : rng.int(1, 3);
      const sources = rng.sample(FUNDING_SOURCES, nSrc).sort((a, b) => FUNDING_SOURCES.indexOf(a) - FUNDING_SOURCES.indexOf(b));
      const acresRange = { 'Living shoreline': [0.5, 8], 'Oyster reef': [1, 15], 'Marsh restoration': [10, 420], 'Dune and beach': [5, 60], 'Wetland migration corridor': [20, 300], 'Green stormwater': [0.5, 5], 'Land conservation': [30, 900] }[type];
      const acres = round(rng.between(acresRange[0], acresRange[1]), 0.1);
      const ftRange = { 'Living shoreline': [300, 4200], 'Oyster reef': [200, 2600], 'Dune and beach': [500, 6000], 'Marsh restoration': [0, 3000] }[type];
      let shoreline = ftRange ? round(rng.between(ftRange[0], ftRange[1]), 10) : null;
      if (type === 'Marsh restoration' && shoreline < 800) shoreline = null;
      let start = null;
      if (stage === 'Complete') start = addDays('2023-02-01', rng.int(0, 820));
      else if (stage === 'Construction') start = addDays('2025-06-01', rng.int(0, 520));
      else if (stage === 'Funded') start = addDays('2026-09-01', rng.int(0, 330));
      else if (stage === 'Design and permitting') start = rng.next() < 0.8 ? addDays('2027-01-15', rng.int(0, 400)) : null;
      else start = rng.next() < 0.3 ? addDays('2027-06-01', rng.int(0, 500)) : null;
      let end = start ? addMonths(start, rng.int(4, 26)) : null;
      if (stage === 'Complete' && end > '2026-11-20') end = addDays('2026-11-20', -rng.int(0, 200));
      if (stage === 'Complete' && end < start) end = addMonths(start, 3);
      const reviewed = addDays(NOW, -rng.weighted([[rng.int(1, 30), 45], [rng.int(31, 59), 30], [rng.int(61, 140), 25]]));
      out.push({
        node: node.code, nodeName: node.name, id: `${node.code}-${String(i + 1).padStart(3, '0')}`, name,
        county: PLACE_COUNTY[place], type, stage, health, partner: rng.pick(node.partners), lead: node.lead,
        cost, secured, sources, acres, shoreline, start, end, lat: r4(lat), lon: r4(lon), reviewed,
      });
    }
  }
  return out;
}

// ---------- cell helpers in the API's shape ----------
const mdy = (iso) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(2, 4)}`;
const C = {
  text: (v) => (v === null || v === undefined || v === '' ? null : { value: String(v), displayValue: String(v) }),
  num: (v) => (v === null || v === undefined ? null : { value: v, displayValue: String(v) }),
  money: (v) => (v === null || v === undefined ? null : { value: v, displayValue: '$' + v.toLocaleString('en-US') }),
  date: (iso) => (iso ? { value: iso, displayValue: mdy(iso) } : null),
  contact: (c) => (c ? { value: c.email, displayValue: c.name, objectValue: { objectType: 'CONTACT', email: c.email, name: c.name } } : null),
  multi: (arr) => (arr && arr.length ? { value: arr.join(', '), displayValue: arr.join(', '), objectValue: { objectType: 'MULTI_PICKLIST', values: arr.slice() } } : null),
};

function shorthandMoney(v) {
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  return `$${Math.round(v / 1000)}K`;
}

const SEASON = [['Winter', 0], ['Spring', 2], ['Summer', 5], ['Fall', 8]];

// Each node's columns as they grew. `get` returns a cell for a project, or null for blank.
function nodeColumns(code, rng) {
  const P = {
    CBD: [
      { title: 'Project Name', type: 'TEXT_NUMBER', primary: true, get: (p) => C.text(p.name) },
      { title: 'Project ID', type: 'TEXT_NUMBER', get: (p) => C.text(p.id) },
      { title: 'County', type: 'TEXT_NUMBER', get: (p) => C.text(p.county) },
      { title: 'NBS Type', type: 'PICKLIST', options: NBS_TYPES, get: (p) => C.text(p.type) },
      { title: 'Stage', type: 'TEXT_NUMBER', get: (p) => C.text(rng.pick({ Concept: ['Concept', 'concept'], 'Design and permitting': ['Design & Permitting', 'Design', 'Permitting'], Funded: ['Funded'], Construction: ['Construction', 'In construction'], Complete: ['Complete', 'Completed'] }[p.stage])) },
      { title: 'Health', type: 'TEXT_NUMBER', get: (p) => C.text(rng.pick({ 'On track': ['On track', 'OK', 'on track'], 'Needs attention': ['Needs attention', 'At risk'], Stalled: ['Stalled', 'On hold'] }[p.health])) },
      { title: 'Lead Partner', type: 'TEXT_NUMBER', get: (p) => C.text(p.partner) },
      { title: 'Node Lead', type: 'CONTACT_LIST', get: (p) => C.contact(p.lead) },
      { title: 'Estimated Cost', type: 'TEXT_NUMBER', get: (p) => C.money(p.cost) },
      { title: 'Funding Secured', type: 'TEXT_NUMBER', get: (p) => C.money(p.secured) },
      { title: 'Funding Sources', type: 'MULTI_PICKLIST', options: FUNDING_SOURCES, get: (p) => C.multi(p.sources) },
      { title: 'Acres', type: 'TEXT_NUMBER', get: (p) => C.num(p.acres) },
      { title: 'Shoreline (ft)', type: 'TEXT_NUMBER', get: (p) => C.num(p.shoreline) },
      { title: 'Start Date', type: 'DATE', get: (p) => C.date(p.start) },
      { title: 'Est. Completion', type: 'DATE', get: (p) => C.date(p.end) },
      { title: 'Latitude', type: 'TEXT_NUMBER', get: (p) => C.num(p.lat) },
      { title: 'Longitude', type: 'TEXT_NUMBER', get: (p) => C.num(p.lon) },
      { title: 'Last Reviewed', type: 'DATE', get: (p) => C.date(p.reviewed) },
    ],
    BAR: [
      { title: 'Project Name', type: 'TEXT_NUMBER', primary: true, get: (p) => C.text(p.name) },
      { title: 'Parish', type: 'TEXT_NUMBER', get: (p) => C.text(p.county) },
      { title: 'Project Type', type: 'PICKLIST', options: ['Marsh creation', 'Ridge restoration', 'Living shoreline', 'Oyster reef', 'Barrier island', 'Conservation servitude', 'Green infrastructure'],
        get: (p) => C.text(p._barType) },
      { title: 'Stage', type: 'PICKLIST', options: ['Planning', 'Engineering & Design', 'Funded', 'Construction', 'Completed'],
        get: (p) => C.text({ Concept: 'Planning', 'Design and permitting': 'Engineering & Design', Funded: 'Funded', Construction: 'Construction', Complete: 'Completed' }[p.stage]) },
      { title: 'Project Status', type: 'PICKLIST', symbol: 'RYG', options: ['Green', 'Yellow', 'Red'],
        get: (p) => C.text({ 'On track': 'Green', 'Needs attention': 'Yellow', Stalled: 'Red' }[p.health]) },
      { title: 'Sponsor', type: 'TEXT_NUMBER', get: (p) => C.text(p.partner) },
      { title: 'Project Manager', type: 'CONTACT_LIST', get: (p) => C.contact(p.lead) },
      { title: 'Cost Estimate', type: 'TEXT_NUMBER', get: (p) => C.money(p.cost) },
      { title: 'Funds Secured', type: 'TEXT_NUMBER', get: (p) => C.money(p.secured) },
      { title: 'Funding Sources', type: 'MULTI_PICKLIST', options: FUNDING_SOURCES, get: (p) => C.multi(p.sources) },
      { title: 'Acres', type: 'TEXT_NUMBER', get: (p) => C.num(p.acres) },
      { title: 'Start Date', type: 'DATE', get: (p) => C.date(p.start) },
      { title: 'Completion Date', type: 'DATE', get: (p) => C.date(p.end) },
      { title: 'Coordinates', type: 'TEXT_NUMBER', get: (p) => C.text(`${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`) },
      { title: 'Last Update', type: 'DATE', get: (p) => C.date(p.reviewed) },
    ],
    MSS: [
      { title: 'Project Name', type: 'TEXT_NUMBER', primary: true, get: (p) => C.text(p.name) },
      { title: 'Project ID', type: 'TEXT_NUMBER', get: (p) => C.text(p.id) },
      { title: 'Node', type: 'PICKLIST', options: NODES.map((n) => n.name), get: (p) => C.text(p.nodeName) },
      { title: 'County', type: 'TEXT_NUMBER', get: (p) => C.text(p.county) },
      { title: 'NBS Type', type: 'PICKLIST', options: NBS_TYPES, get: (p) => C.text(p.type) },
      { title: 'Stage', type: 'MULTI_PICKLIST', options: STAGES, get: (p) => C.multi(p._mssStages || [p.stage]) },
      { title: 'Health', type: 'PICKLIST', options: HEALTH, get: (p) => C.text(p.health) },
      { title: 'Lead Partner', type: 'TEXT_NUMBER', get: (p) => C.text(p.partner) },
      { title: 'Node Lead', type: 'CONTACT_LIST', get: (p) => C.contact(p.lead) },
      { title: 'Estimated Cost', type: 'TEXT_NUMBER', get: (p) => C.money(p.cost) },
      { title: 'Funding Secured', type: 'TEXT_NUMBER', get: (p) => C.money(p.secured) },
      { title: 'Funding Sources', type: 'TEXT_NUMBER', get: (p) => C.text(p.sources.join(', ')) },
      { title: 'Acres', type: 'TEXT_NUMBER', get: (p) => C.num(p.acres) },
      { title: 'Shoreline (ft)', type: 'TEXT_NUMBER', get: (p) => C.num(p.shoreline) },
      { title: 'Start Date', type: 'DATE', get: (p) => C.date(p.start) },
      { title: 'Est. Completion', type: 'DATE', get: (p) => C.date(p.end) },
      { title: 'Latitude', type: 'TEXT_NUMBER', get: (p) => (p._noLoc ? null : C.num(p.lat)) },
      { title: 'Longitude', type: 'TEXT_NUMBER', get: (p) => (p._noLoc ? null : C.num(p.lon)) },
      { title: 'Last Reviewed', type: 'DATE', get: (p) => C.date(p.reviewed) },
      { title: 'Community Meeting Date', type: 'DATE', get: (p) => C.date(p._meeting) },
    ],
    PER: [
      { title: 'Project', type: 'TEXT_NUMBER', primary: true, get: (p) => C.text(p.name) },
      { title: 'ID', type: 'TEXT_NUMBER', get: (p) => C.text(p._rawId || p.id) },
      { title: 'County', type: 'TEXT_NUMBER', get: (p) => C.text(p.county) },
      { title: 'Type', type: 'PICKLIST', options: [...NBS_TYPES, 'Living shoreline (hybrid)'], get: (p) => C.text(p._perType || p.type) },
      { title: 'Phase', type: 'PICKLIST', options: ['Idea', 'Design', 'Permitting', 'Funded', 'Construction', 'Built'],
        get: (p) => C.text(p._perPhase) },
      { title: 'Health', type: 'PICKLIST', options: HEALTH, get: (p) => C.text(p.health) },
      { title: 'Partner', type: 'TEXT_NUMBER', get: (p) => C.text(p.partner) },
      { title: 'Lead', type: 'TEXT_NUMBER', get: (p) => C.text(p.lead.name) },
      { title: 'Budget', type: 'TEXT_NUMBER', get: (p) => C.text(p._tbd ? 'TBD' : shorthandMoney(p.cost)) },
      { title: 'Secured', type: 'TEXT_NUMBER', get: (p) => C.money(p.secured) },
      { title: 'Funding Source', type: 'PICKLIST', options: FUNDING_SOURCES, get: (p) => C.text(p.sources[0] || null) },
      { title: 'Acres', type: 'TEXT_NUMBER', get: (p) => C.num(p.acres) },
      { title: 'Shoreline (mi)', type: 'TEXT_NUMBER', get: (p) => C.num(p.shoreline === null ? null : Math.round((p.shoreline / 5280) * 100) / 100) },
      { title: 'Start', type: 'TEXT_NUMBER', get: (p) => C.text(p._perStart) },
      { title: 'End', type: 'DATE', get: (p) => C.date(p.end) },
      { title: 'Latitude', type: 'TEXT_NUMBER', get: (p) => C.num(p._swap ? p.lon : p.lat) },
      { title: 'Longitude', type: 'TEXT_NUMBER', get: (p) => C.num(p._swap ? p.lat : p.lon) },
    ],
    PAN: [
      { title: 'Project Name', type: 'TEXT_NUMBER', primary: true, get: (p) => C.text(p.name) },
      { title: 'Project ID', type: 'TEXT_NUMBER', get: (p) => C.text(p.id) },
      { title: 'Priority Tier', type: 'PICKLIST', options: ['Tier 1', 'Tier 2', 'Tier 3'], get: (p) => C.text(p._tier) },
      { title: 'County', type: 'TEXT_NUMBER', get: (p) => C.text(p.county) },
      { title: 'NBS Type', type: 'PICKLIST', options: ['Living Shoreline', 'Oyster Reef', 'Marsh', 'Dune/Beach', 'Wetland Migration', 'Stormwater (green infrastructure)', 'Conservation'],
        get: (p) => C.text({ 'Living shoreline': 'Living Shoreline', 'Oyster reef': 'Oyster Reef', 'Marsh restoration': 'Marsh', 'Dune and beach': 'Dune/Beach', 'Wetland migration corridor': 'Wetland Migration', 'Green stormwater': 'Stormwater (green infrastructure)', 'Land conservation': 'Conservation' }[p.type]) },
      { title: 'Stage', type: 'PICKLIST', options: ['Concept', 'Design/Permitting', 'Funded', 'Under Construction', 'Complete'],
        get: (p) => C.text({ Concept: 'Concept', 'Design and permitting': 'Design/Permitting', Funded: 'Funded', Construction: 'Under Construction', Complete: 'Complete' }[p.stage]) },
      { title: 'Status', type: 'TEXT_NUMBER', get: (p) => C.text(rng.pick({ 'On track': ['On track', 'on track', 'On Track', 'OK'], 'Needs attention': ['Behind', 'Needs attention', 'behind schedule'], Stalled: ['Stalled', 'On hold'] }[p.health])) },
      { title: 'Lead Partner', type: 'TEXT_NUMBER', get: (p) => C.text(p.partner) },
      { title: 'Node Lead', type: 'CONTACT_LIST', get: (p) => C.contact(p.lead) },
      { title: 'Est. Cost', type: 'TEXT_NUMBER', get: (p) => C.money(p.cost) },
      { title: 'Funding Secured', type: 'TEXT_NUMBER', get: (p) => C.money(p.secured) },
      { title: 'Funding Source(s)', type: 'MULTI_PICKLIST', options: FUNDING_SOURCES, get: (p) => C.multi(p.sources) },
      { title: 'Acres', type: 'TEXT_NUMBER', get: (p) => C.num(p.acres) },
      { title: 'Shoreline (ft)', type: 'TEXT_NUMBER', get: (p) => C.num(p.shoreline) },
      { title: 'Start', type: 'DATE', get: (p) => C.date(p.start) },
      { title: 'Completion', type: 'DATE', get: (p) => C.date(p.end) },
      { title: 'Lat', type: 'TEXT_NUMBER', get: (p) => C.num(p.lat) },
      { title: 'Long', type: 'TEXT_NUMBER', get: (p) => C.num(p._signLost ? -p.lon : p.lon) },
      { title: 'Last Reviewed', type: 'DATE', get: (p) => C.date(p.reviewed) },
    ],
  };
  return P[code];
}

// Plant the node-specific problems on the canonical projects. Returns the ground-truth list.
function plant(code, list, rng) {
  const truth = [];
  const pickRows = (n, filter = () => true) => rng.sample(list.filter(filter), n);
  if (code === 'CBD') {
    const [far] = pickRows(1, (p) => p.lat > 27.6);
    far._outside = true; truth.push({ kind: 'outside-node', id: far.id });
    for (const p of pickRows(2, (p) => p.stage !== 'Complete' && p.cost > 200000 && !p._outside)) { p._overSecured = true; truth.push({ kind: 'secured-gt-cost', id: p.id }); }
    const [late] = pickRows(1, (p) => p.start && p.end && !p._overSecured && !p._outside);
    late._endBefore = true; truth.push({ kind: 'end-before-start', id: late.id });
  }
  if (code === 'BAR') {
    for (const p of list) {
      p._barType = { 'Marsh restoration': 'Marsh creation', 'Living shoreline': 'Living shoreline', 'Oyster reef': 'Oyster reef', 'Dune and beach': 'Barrier island', 'Land conservation': 'Conservation servitude', 'Green stormwater': 'Green infrastructure', 'Wetland migration corridor': 'Conservation servitude' }[p.type];
    }
    for (const p of pickRows(2, (p) => p.type === 'Marsh restoration')) { p._barType = 'Ridge restoration'; truth.push({ kind: 'type-review', id: p.id }); }
    for (const p of list) if ((p.type === 'Living shoreline' || p.type === 'Oyster reef') && p.shoreline) truth.push({ kind: 'needs-footage', id: p.id });
  }
  if (code === 'MSS') {
    for (const p of pickRows(4)) { p._noLoc = true; truth.push({ kind: 'no-location', id: p.id }); }
    for (const p of pickRows(2, (p) => p.stage === 'Construction' || p.stage === 'Funded')) {
      p._mssStages = p.stage === 'Construction' ? ['Funded', 'Construction'] : ['Design and permitting', 'Funded'];
      truth.push({ kind: 'multi-stage', id: p.id });
    }
    for (const p of list) if (rng.next() < 0.4) p._meeting = addDays(NOW, -rng.int(20, 300));
  }
  if (code === 'PER') {
    for (const p of list) {
      p._perPhase = { Concept: 'Idea', 'Design and permitting': rng.pick(['Design', 'Permitting']), Funded: 'Funded', Construction: 'Construction', Complete: 'Built' }[p.stage];
      if (p.type === 'Living shoreline' && rng.next() < 0.4) p._perType = 'Living shoreline (hybrid)';
      p._perStart = p.start;
    }
    for (const p of pickRows(5, (p) => p.start)) {
      const m = Number(p.start.slice(5, 7)) - 1;
      p._perStart = rng.next() < 0.5 ? `${SEASON.slice().reverse().find(([, sm]) => m >= sm)[0]} ${p.start.slice(0, 4)}` : `Q${Math.floor(m / 3) + 1} ${p.start.slice(0, 4)}`;
      truth.push({ kind: 'approx-date', id: p.id });
    }
    for (const p of pickRows(3, (p) => p.stage === 'Concept' || p.stage === 'Design and permitting')) { p._tbd = true; truth.push({ kind: 'cost-text', id: p.id }); }
    for (const p of pickRows(2, (p) => !p._tbd)) { p._swap = true; truth.push({ kind: 'swapped', id: p.id }); }
    // one ID typed twice for two different projects
    const later = list[list.length - 6];
    later._rawId = list[10].id; truth.push({ kind: 'dup-id', id: later.id, rawId: list[10].id });
    // one row pasted twice
    truth.push({ kind: 'dup-row', id: list[20].id });
  }
  if (code === 'PAN') {
    for (const p of list) p._tier = rng.pick(['Tier 1', 'Tier 2', 'Tier 2', 'Tier 3']);
    for (const p of pickRows(3)) { p._signLost = true; truth.push({ kind: 'lon-sign', id: p.id }); }
  }
  // apply value-level plants that change the "true" record for every renderer
  for (const p of list) {
    if (p._outside) p.lat = Math.round((p.lat - 1) * 10000) / 10000;
    if (p._overSecured) p.secured = Math.round(p.cost * 1.18 / 1000) * 1000;
    if (p._endBefore) p.end = addDays(p.start, -45);
  }
  return truth.map((t) => ({ node: code, ...t }));
}

// Build the five raw sheets (API shape) and the planted-problem list.
export function buildProgram(seed = SEED) {
  const projects = canonicalProjects(seed);
  const rng = makeRng(seed ^ 0x5eed);
  const sheets = {};
  const truth = [];
  NODES.forEach((node, ni) => {
    const list = projects.filter((p) => p.node === node.code);
    truth.push(...plant(node.code, list, rng));
    const cols = nodeColumns(node.code, rng);
    const columns = cols.map((c, ci) => ({
      id: 7000000000000000 + (ni + 1) * 1000 + ci, version: c.type === 'MULTI_PICKLIST' ? 2 : 0, index: ci, title: c.title, type: c.type,
      ...(c.primary ? { primary: true } : {}), ...(c.options ? { options: c.options } : {}), ...(c.symbol ? { symbol: c.symbol } : {}), validation: false, width: 150,
    }));
    let rowList = list.slice();
    if (node.code === 'PER') rowList.splice(21, 0, list[20]); // the pasted-twice row
    const rows = rowList.map((p, ri) => {
      const id = 5000000000000000 + (ni + 1) * 100000 + ri;
      const cells = [];
      cols.forEach((c, ci) => {
        const cell = c.get(p);
        if (cell) cells.push({ columnId: columns[ci].id, ...cell });
      });
      return {
        id, rowNumber: ri + 1, expanded: true,
        createdAt: '2025-03-03T15:00:00Z', modifiedAt: `${p.reviewed}T16:20:00Z`,
        permalink: `https://app.smartsheet.com/sheets/FICTIONAL${node.code}?rowId=${id}`,
        cells, _truthId: p.id,
      };
    });
    sheets[node.code] = {
      id: node.sheetId, name: `${node.name} node projects`, version: 41 + ni, totalRowCount: rows.length,
      accessLevel: 'VIEWER', permalink: `https://app.smartsheet.com/sheets/FICTIONAL${node.code}`,
      columns, rows,
    };
  });
  return { projects, sheets, truth };
}

// Strip the private truth markers so the sheet looks exactly like an API response.
export function publicSheet(sheet) {
  return { ...sheet, rows: sheet.rows.map(({ _truthId, ...r }) => r) };
}
