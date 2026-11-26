// State model, strict decimal validation and the plain-decimal URL hash codec.
// One parser (parseDecimal) guards every way a number can enter: typed inputs, the URL hash
// and JSON import. The serializer never emits scientific notation.

import { PRESETS, PRESET_IDS, STATE_CODES, getPreset } from './presets.mjs';

export const SCHEMA_VERSION = 1;
export const MAX_PROJECTS = 12;
export const MAX_NAME = 60;
export const MAX_HASH = 16000;

const PLAIN = /^-?\d+(?:\.\d+)?$/;

/**
 * Strict decimal parser. Accepts only optional minus, digits, and one optional fraction part.
 * Rejects empty strings, NaN, Infinity, 1e7, 1e-7, 0x10, 50abc, .5, +5, 1,000 and out-of-range values.
 * Returns { ok: true, value } or { ok: false, code: 'empty' | 'format' | 'decimals' | 'range' }.
 */
export function parseDecimal(raw, spec) {
  if (typeof raw !== 'string') return { ok: false, code: 'format' };
  const s = raw.trim();
  if (s === '') return { ok: false, code: 'empty' };
  if (s.length > 24 || !PLAIN.test(s)) return { ok: false, code: 'format' };
  const frac = s.includes('.') ? s.split('.')[1].length : 0;
  if (frac > spec.dp) return { ok: false, code: 'decimals' };
  const value = Number(s);
  if (!Number.isFinite(value)) return { ok: false, code: 'format' };
  if (value < spec.min || value > spec.max) return { ok: false, code: 'range' };
  return { ok: true, value: value === 0 ? 0 : value };
}

/** Plain decimal text with at most dp decimals and never an exponent. */
export function plainDecimal(n, dp = 4) {
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new RangeError('plainDecimal needs a finite number');
  if (Math.abs(n) >= 1e15) throw new RangeError('plainDecimal value out of supported range');
  let s = n.toFixed(dp);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}

const money = { min: 0, max: 1000000, dp: 2 };

// Scalar fields: hash key, kind, limits. Order here is the hash order.
export const FIELDS = Object.freeze([
  { key: 'lang', h: 'l', kind: 'enum', values: ['en', 'es'] },
  { key: 'preset', h: 'p', kind: 'enum', values: PRESET_IDS },
  { key: 'filingStatus', h: 'fs', kind: 'enum', values: ['single', 'dependent'] },
  { key: 'stateCode', h: 'sx', kind: 'enum', values: STATE_CODES },
  { key: 'stateRatePct', h: 'sr', kind: 'num', min: 0, max: 13.3, dp: 4 },
  { key: 'w2Wages', h: 'w2', kind: 'num', ...money },
  { key: 'w2Withholding', h: 'wh', kind: 'num', ...money },
  { key: 'unearnedIncome', h: 'ui', kind: 'num', ...money },
  { key: 'priorYearKnown', h: 'pk', kind: 'bool' },
  { key: 'priorYearTax', h: 'py', kind: 'num', ...money },
  { key: 'priorAgiOver150k', h: 'pa', kind: 'bool' },
  { key: 'qbi', h: 'qb', kind: 'bool' },
  { key: 'setAsideMode', h: 'am', kind: 'enum', values: ['auto', 'manual'] },
  { key: 'setAsidePct', h: 'ap', kind: 'num', min: 0, max: 100, dp: 2 },
  { key: 'startingBuffer', h: 'sb', kind: 'num', ...money },
  { key: 'bufferMonths', h: 'bm', kind: 'num', min: 0, max: 12, dp: 1 },
  { key: 'reinvestPct', h: 'ri', kind: 'num', min: 0, max: 100, dp: 2 },
  { key: 'drawMode', h: 'dm', kind: 'enum', values: ['auto', 'fixed'] },
  { key: 'fixedDraw', h: 'dr', kind: 'num', ...money },
  { key: 'stressStart', h: 'ss', kind: 'num', min: 0, max: 10, dp: 0 },
  { key: 'stressMode', h: 'sm', kind: 'enum', values: ['top', 'zero'] },
  { key: 'takeHomeGoal', h: 'tg', kind: 'num', ...money },
  { key: 'billableHoursWeek', h: 'bh', kind: 'num', min: 0.5, max: 80, dp: 2 },
  { key: 'adminPct', h: 'ad', kind: 'num', min: 0, max: 90, dp: 2 },
  { key: 'overheadMonthly', h: 'oh', kind: 'num', ...money },
  { key: 'weeksOff', h: 'wo', kind: 'num', min: 0, max: 40, dp: 0 },
  { key: 'currentRate', h: 'cr', kind: 'num', min: 0, max: 10000, dp: 2 },
  { key: 'minimumWage', h: 'mw', kind: 'num', min: 0, max: 100, dp: 2 },
  { key: 'projectHours', h: 'ph', kind: 'num', min: 0.25, max: 2000, dp: 2 },
  { key: 'scopeBufferPct', h: 'sc', kind: 'num', min: 0, max: 100, dp: 2 }
]);

export const FIELD_BY_KEY = Object.freeze(Object.fromEntries(FIELDS.map((f) => [f.key, f])));
const FIELD_BY_HASH = new Map(FIELDS.map((f) => [f.h, f]));

export const CELL_SPEC = Object.freeze({ min: 0, max: 1000000, dp: 2 });
export const PROJECT_SPECS = Object.freeze({
  fee: Object.freeze({ min: 0, max: 1000000, dp: 2 }),
  estHours: Object.freeze({ min: 0.25, max: 5000, dp: 2 }),
  actualHours: Object.freeze({ min: 0, max: 5000, dp: 2 })
});

/** Replace lone surrogates so encodeURIComponent can never throw on a cleaned name. */
function wellFormedText(s) {
  return s.replace(/[\uD800-\uDFFF]/g, (ch, i, all) => {
    const code = ch.charCodeAt(0);
    if (code <= 0xDBFF) {
      const next = all.charCodeAt(i + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) return ch;
    } else {
      const prev = all.charCodeAt(i - 1);
      if (prev >= 0xD800 && prev <= 0xDBFF) return ch;
    }
    return '\uFFFD';
  });
}

/** Strip control and invisible format characters, collapse spaces, trim, and cap code points. */
export function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = wellFormedText(raw)
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(cleaned).slice(0, MAX_NAME).join('');
}

/** A fresh state from a preset. */
export function defaultState(presetId = 'webdesign', lang = 'en') {
  const p = getPreset(presetId);
  return {
    v: SCHEMA_VERSION,
    lang: lang === 'es' ? 'es' : 'en',
    preset: p.id,
    filingStatus: p.filingStatus,
    stateCode: p.stateCode,
    stateRatePct: p.tax.stateRatePct,
    w2Wages: p.tax.w2Wages,
    w2Withholding: p.tax.w2Withholding,
    unearnedIncome: p.tax.unearnedIncome,
    priorYearKnown: true,
    priorYearTax: p.tax.priorYearTax,
    priorAgiOver150k: false,
    qbi: true,
    setAsideMode: 'auto',
    setAsidePct: 15,
    startingBuffer: p.plan.startingBuffer,
    bufferMonths: p.plan.bufferMonths,
    reinvestPct: p.plan.reinvestPct,
    drawMode: 'auto',
    fixedDraw: 0,
    stressStart: p.plan.stressStart,
    stressMode: p.plan.stressMode,
    ...p.pricing,
    streams: p.streams.map((s) => s.monthly.slice()),
    expenses: p.expenses.map((e) => e.monthly.slice()),
    projects: p.projects.map((x) => ({ name: x.name[lang === 'es' ? 'es' : 'en'], fee: x.fee, estHours: x.estHours, actualHours: x.actualHours, sampleKey: x.key })),
    isSyntheticSample: true
  };
}

export const SAMPLE_KEY_RE = /^[a-z][a-z0-9]*(?:\.[a-z0-9]+)?$/;

/** Fill in stable sample keys for links or files written before keys existed. */
export function inferSampleKeys(presetId, projects) {
  const samples = getPreset(presetId).projects;
  for (const p of projects) {
    if (typeof p.sampleKey === 'string' && SAMPLE_KEY_RE.test(p.sampleKey) && samples.some((x) => x.key === p.sampleKey)) continue;
    const match = samples.find((x) => p.fee === x.fee && p.estHours === x.estHours && p.actualHours === x.actualHours && (p.name === x.name.en || p.name === x.name.es));
    if (match) p.sampleKey = match.key;
    else delete p.sampleKey;
  }
  return projects;
}

/** Translate built-in sample project names by stable key, never by row position. */
export function localizeSampleProjects(state, lang = state.lang) {
  const samples = new Map(getPreset(state.preset).projects.map((x) => [x.key, x]));
  inferSampleKeys(state.preset, state.projects);
  for (const p of state.projects) {
    const sample = samples.get(p.sampleKey);
    if (!sample) continue;
    if (p.name === sample.name.en || p.name === sample.name.es) p.name = sample.name[lang === 'es' ? 'es' : 'en'];
  }
  return state;
}

/** True when every value is exactly the untouched preset sample in the current language. */
export function isUnmodifiedSampleState(state) {
  const d = defaultState(state.preset, state.lang);
  for (const f of FIELDS) if (state[f.key] !== d[f.key]) return false;
  const rowsEqual = (a, b) => a.length === b.length && a.every((row, i) => row.length === b[i].length && row.every((v, m) => v === b[i][m]));
  if (!rowsEqual(state.streams, d.streams) || !rowsEqual(state.expenses, d.expenses)) return false;
  if (state.projects.length !== d.projects.length) return false;
  return state.projects.every((p, i) => {
    const q = d.projects[i];
    return p.name === q.name && p.fee === q.fee && p.estHours === q.estHours && p.actualHours === q.actualHours && p.sampleKey === q.sampleKey;
  });
}

function fieldText(f, value) {
  if (f.kind === 'bool') return value ? '1' : '0';
  if (f.kind === 'enum') return value;
  return plainDecimal(value, f.dp);
}

/** Validate one scalar field from text. Returns { ok, value } or { ok: false, code }. */
export function parseField(f, text) {
  if (f.kind === 'enum') return f.values.includes(text) ? { ok: true, value: text } : { ok: false, code: 'format' };
  if (f.kind === 'bool') return text === '1' || text === '0' ? { ok: true, value: text === '1' } : { ok: false, code: 'format' };
  return parseDecimal(text, f);
}

const rowText = (row) => row.map((x) => plainDecimal(x, CELL_SPEC.dp)).join('~');

/** State to a URL hash. Every number is written as plain decimal text. */
export function serializeHash(state) {
  const parts = [`v=${SCHEMA_VERSION}`];
  for (const f of FIELDS) parts.push(`${f.h}=${fieldText(f, state[f.key])}`);
  parts.push(`sy=${state.isSyntheticSample === false ? '0' : '1'}`);
  state.streams.forEach((row, i) => parts.push(`i${i}=${rowText(row)}`));
  state.expenses.forEach((row, i) => parts.push(`e${i}=${rowText(row)}`));
  const pj = state.projects.map((x) => {
    const bits = [
      encodeURIComponent(x.name),
      plainDecimal(x.fee, 2), plainDecimal(x.estHours, 2), plainDecimal(x.actualHours, 2)
    ];
    if (x.sampleKey) bits.push(encodeURIComponent(x.sampleKey));
    return bits.join(',');
  }).join('|');
  parts.push(`pj=${pj}`);
  return `#${parts.join('&')}`;
}

function parseRow(text) {
  const cells = text.split('~');
  if (cells.length !== 12) return null;
  const out = [];
  for (const c of cells) {
    const r = parseDecimal(c, CELL_SPEC);
    if (!r.ok) return null;
    out.push(r.value);
  }
  return out;
}

/** Parse one project from its hash text, or null. */
function parseProjectText(text) {
  const bits = text.split(',');
  if (bits.length !== 4 && bits.length !== 5) return null;
  let name;
  let sampleKey;
  try {
    name = cleanName(decodeURIComponent(bits[0]));
    if (bits.length === 5) {
      sampleKey = decodeURIComponent(bits[4]);
      if (!SAMPLE_KEY_RE.test(sampleKey)) return null;
    }
  } catch { return null; }
  if (!name) return null;
  const fee = parseDecimal(bits[1], PROJECT_SPECS.fee);
  const est = parseDecimal(bits[2], PROJECT_SPECS.estHours);
  const act = parseDecimal(bits[3], PROJECT_SPECS.actualHours);
  if (!fee.ok || !est.ok || !act.ok) return null;
  const out = { name, fee: fee.value, estHours: est.value, actualHours: act.value };
  if (sampleKey) out.sampleKey = sampleKey;
  return out;
}

/**
 * URL hash to state. Never throws. Unknown keys are ignored; invalid values keep the preset
 * default and are listed in notices so the page can say what was reset.
 */
export function parseHash(hash) {
  const notices = [];
  const text = typeof hash === 'string' ? hash.replace(/^#/, '') : '';
  if (!text) return { state: defaultState(), notices, empty: true };
  if (text.length > MAX_HASH) return { state: defaultState(), notices: [{ key: 'hash', code: 'tooLong' }], empty: false };
  const pairs = new Map();
  for (const part of text.split('&')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq);
    if (!pairs.has(k)) pairs.set(k, part.slice(eq + 1));
  }
  const presetText = pairs.get('p');
  const preset = PRESET_IDS.includes(presetText) ? presetText : 'webdesign';
  if (presetText !== undefined && preset !== presetText) notices.push({ key: 'p', code: 'format' });
  const state = defaultState(preset);
  for (const f of FIELDS) {
    if (f.key === 'preset' || !pairs.has(f.h)) continue;
    let raw = pairs.get(f.h);
    if (raw.includes('%')) {
      try { raw = decodeURIComponent(raw); } catch { notices.push({ key: f.h, code: 'badEscape' }); continue; }
    }
    const r = parseField(f, raw);
    if (r.ok) state[f.key] = r.value;
    else notices.push({ key: f.h, code: r.code });
  }
  state.streams.forEach((_, i) => {
    if (!pairs.has(`i${i}`)) return;
    const row = parseRow(pairs.get(`i${i}`));
    if (row) state.streams[i] = row;
    else notices.push({ key: `i${i}`, code: 'format' });
  });
  state.expenses.forEach((_, i) => {
    if (!pairs.has(`e${i}`)) return;
    const row = parseRow(pairs.get(`e${i}`));
    if (row) state.expenses[i] = row;
    else notices.push({ key: `e${i}`, code: 'format' });
  });
  if (pairs.has('pj')) {
    const raw = pairs.get('pj');
    const items = raw === '' ? [] : raw.split('|');
    const projects = [];
    for (const item of items.slice(0, MAX_PROJECTS)) {
      const pj = parseProjectText(item);
      if (pj) projects.push(pj);
      else notices.push({ key: 'pj', code: 'format' });
    }
    if (items.length > MAX_PROJECTS) notices.push({ key: 'pj', code: 'range' });
    state.projects = projects;
  }
  localizeSampleProjects(state, state.lang);
  if (pairs.has('sy')) {
    const raw = pairs.get('sy');
    if (raw === '1' || raw === '0') state.isSyntheticSample = raw === '1' && isUnmodifiedSampleState(state);
    else {
      notices.push({ key: 'sy', code: 'format' });
      state.isSyntheticSample = isUnmodifiedSampleState(state);
    }
  } else {
    state.isSyntheticSample = isUnmodifiedSampleState(state);
  }
  return { state, notices, empty: false };
}

/** Engine inputs derived from state. */
export function effectiveStateRate(state) {
  return state.stateCode === 'OTHER' ? state.stateRatePct : 0;
}

export function scheduleOf(state) {
  const p = getPreset(state.preset);
  return {
    streams: p.streams.map((s, i) => ({ id: s.id, monthly: state.streams[i] })),
    expenses: p.expenses.map((e, i) => ({ id: e.id, monthly: state.expenses[i] }))
  };
}

export { PRESETS };
