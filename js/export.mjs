// CSV export with spreadsheet formula-injection defense, and JSON scenario export/import with
// prototype-pollution and schema validation. Pure functions; the page does the downloading.

import { FIELDS, FIELD_BY_KEY, parseField, plainDecimal, cleanName, defaultState, CELL_SPEC, PROJECT_SPECS, parseDecimal, MAX_PROJECTS, SCHEMA_VERSION, SAMPLE_KEY_RE, inferSampleKeys, localizeSampleProjects } from './state.mjs';
import { getPreset } from './presets.mjs';
import { t, num } from './i18n.mjs';

// Leading characters a spreadsheet may skip before it decides a cell is a formula:
// whitespace, C0 and C1 controls, and invisible format characters (zero-width, bidi marks,
// word joiner, BOM, variation selectors, Hangul fillers).
const LEADING_INVISIBLE = /^[\s\u0000-\u001F\u007F-\u009F\u00A0\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB]+/;
// Formula triggers, including full-width and small-form look-alikes and the minus sign.
const TRIGGER = /^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\uFE62\uFE63\uFE66\u2212]/;

/** Prefix ' to any text a spreadsheet could read as a formula. */
export function neutralizeCell(text) {
  const s = String(text);
  const lead = (s.match(LEADING_INVISIBLE) || [''])[0];
  // A tab, CR or LF anywhere in the leading invisible run, or a trigger right after it.
  if (/[\t\r\n]/.test(lead)) return `'${s}`;
  if (TRIGGER.test(s.slice(lead.length))) return `'${s}`;
  return s;
}

/** One CSV cell. Numbers are typed by the exporter and written plain; all text is neutralized and quoted. */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return plainDecimal(value, 4);
  }
  if (typeof value === 'boolean') return value ? '"TRUE"' : '"FALSE"';
  const safe = neutralizeCell(value);
  return `"${safe.replace(/"/g, '""')}"`;
}

/** RFC 4180 CSV with CRLF line endings and a UTF-8 BOM so spreadsheet apps read accents. */
export function toCsv(rows) {
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** The stress runway wording shown on screen and exported, exactly the same in both places. */
export function stressRunwayText(lang, cf) {
  if (cf.stress.cashOut) return t(lang, 'st.cashOut');
  if (cf.stress.runwayMonths === Infinity) return t(lang, 'st.covered');
  return t(lang, 'st.months', { n: num(lang, cf.stress.runwayMonths, 1) });
}

/** Rows behind the CSV download. Text labels are localized; machine numeric cells stay numeric. */
export function buildCsvRows(state, results) {
  const L = (key, params) => t(state.lang, key, params);
  const { tax, cf, pricing, projects } = results;
  const rows = [
    [L('app.title'), L('tax.year')], [L('disclaimer')], [L('print.profile'), L(`preset.${state.preset}.name`)], [],
    [L('tax.results')],
    ['tax.line.gross', tax.grossReceipts], ['tax.line.expenses', tax.expenses], ['tax.line.profit', tax.netProfit],
    ['tax.line.ne', tax.netEarningsSE], ['tax.line.se', tax.seTax], ['tax.line.addl', tax.addlMedicare], ['tax.line.half', tax.deductibleHalfSE],
    ['tax.line.agi', tax.agi], ['tax.line.std', tax.standardDeduction], ['tax.line.qbi', tax.qbiDeduction],
    ['tax.line.ti', tax.taxableIncome], ['tax.line.income', tax.incomeTax], ['tax.line.federal', tax.federalTotal],
    ['tax.line.state', tax.stateTax], ['tax.line.withholding', tax.withholding], ['tax.line.due', tax.balanceDue]
  ].map((r) => (typeof r[0] === 'string' && r[0].startsWith('tax.line.') ? [L(r[0]), r[1]] : r));
  rows.push([L('kpi.perPayout'), tax.perPayoutRecommendedPct], []);
  rows.push([L('tax.quarterly')], ['tax.q.col.q', 'tax.q.col.due', 'tax.q.col.safe', 'tax.q.col.reserve', 'tax.q.col.vault'].map((k) => L(k)));
  const vaultPays = [...cf.buckets.tax.payments, cf.buckets.tax.dueJan15];
  tax.quarters.forEach((q, i) => rows.push([L('q.label', { q: q.q }), q.due, q.penaltySafe, q.reserve, vaultPays[i]]));
  rows.push([], [L('cf.ledger')], ['month', 'income', 'expense', 'profit', 'taxSet', 'taxPaid', 'draw', 'skim', 'buffer'].map((k) => L(`ledger.${k}`)));
  cf.months.forEach((x, m) => rows.push([L(`monthLong.${m}`), x.income, x.expense, x.profit, x.taxSet, x.taxPaid, x.draw, x.reinvest + x.bonus, x.buffer]));
  rows.push([], [L('print.stress')], [L('st.runway'), stressRunwayText(state.lang, cf)],
    [L('st.bufferAt'), cf.stress.bufferAtPause], [L('st.burn'), cf.stress.avgBurn], [L('st.threshold'), cf.stress.threshold],
    [L('st.shortfall'), cf.stress.shortfall], [L('st.safeDraw'), cf.stress.safeDraw], [L('print.status'), L(`st.status.${cf.stress.status}`)]);
  const pricingValue = (v) => (v === null ? L('pj.na') : v);
  rows.push([], [L('pr.results')], [L('pr.minHourly'), pricingValue(pricing.minHourly)], [L('pr.minProject'), pricingValue(pricing.minProjectQuote)],
    [L('pr.revenue'), pricingValue(pricing.revenueNeeded)], [L('pr.effective'), pricing.effectiveHourly]);
  rows.push([], [L('pj.title')], ['pj.name', 'pj.fee', 'pj.est', 'pj.act', 'pj.quoted', 'pj.real', 'pj.creepCost'].map((k) => L(k)));
  projects.rows.forEach((r) => rows.push([r.name, r.fee, r.estHours, r.actualHours, r.quotedRate, r.effectiveRate, r.creepCost]));
  return rows;
}

// ---------- JSON scenario ----------

export const APP_ID = 'HustleLedger';
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
export const MAX_JSON_BYTES = 262144;

export function exportScenario(state) {
  const scenario = {};
  for (const f of FIELDS) scenario[f.key] = state[f.key];
  scenario.streams = state.streams.map((r) => r.slice());
  scenario.expenses = state.expenses.map((r) => r.slice());
  scenario.projects = state.projects.map((p) => {
    const out = { name: p.name, fee: p.fee, estHours: p.estHours, actualHours: p.actualHours };
    if (p.sampleKey) out.sampleKey = p.sampleKey;
    return out;
  });
  scenario.isSyntheticSample = state.isSyntheticSample !== false;
  return JSON.stringify({ app: APP_ID, schema: SCHEMA_VERSION, taxYear: 2026, scenario }, null, 2);
}

const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;

/** Walk parsed JSON and report any forbidden key or excessive nesting. */
function findForbidden(node, path, depth) {
  if (depth > 6) return { path, code: 'tooDeep' };
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      const r = findForbidden(node[i], `${path}[${i}]`, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (node !== null && typeof node === 'object') {
    for (const k of Object.keys(node)) {
      if (FORBIDDEN.has(k)) return { path: `${path}.${k}`, code: 'forbiddenKey' };
      const r = findForbidden(node[k], `${path}.${k}`, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

/** A JSON value as decimal text for the shared strict parser; numbers keep their shortest form. */
function asDecimalText(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'x';
  if (typeof v === 'string') return v;
  return null;
}

function parseRowValues(arr, path, errors) {
  if (!Array.isArray(arr) || arr.length !== 12) {
    errors.push({ path, code: 'shape' });
    return null;
  }
  const out = [];
  arr.forEach((v, m) => {
    const text = asDecimalText(v);
    const r = text === null ? { ok: false, code: 'type' } : parseDecimal(text, CELL_SPEC);
    if (r.ok) out.push(r.value);
    else errors.push({ path: `${path}[${m}]`, code: r.code });
  });
  return out.length === 12 ? out : null;
}

/**
 * Validate an imported scenario. Returns { ok: true, state } with a freshly built object, or
 * { ok: false, errors: [{ path, code }] }. Never assigns an untrusted key onto anything.
 */
export function importScenario(text) {
  if (typeof text !== 'string') return { ok: false, errors: [{ path: '$', code: 'type' }] };
  if (text.length > MAX_JSON_BYTES) return { ok: false, errors: [{ path: '$', code: 'tooLarge' }] };
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, errors: [{ path: '$', code: 'notJson' }] }; }
  const bad = findForbidden(data, '$', 0);
  if (bad) return { ok: false, errors: [bad] };
  if (!isPlainObject(data)) return { ok: false, errors: [{ path: '$', code: 'shape' }] };
  const errors = [];
  for (const k of Object.keys(data)) if (!['app', 'schema', 'taxYear', 'scenario'].includes(k)) errors.push({ path: `$.${k}`, code: 'unknownKey' });
  if (data.app !== APP_ID || data.schema !== SCHEMA_VERSION || data.taxYear !== 2026) errors.push({ path: '$', code: 'wrongVersion' });
  const sc = data.scenario;
  if (!isPlainObject(sc)) {
    errors.push({ path: '$.scenario', code: 'shape' });
    return { ok: false, errors };
  }
  const allowed = new Set([...FIELDS.map((f) => f.key), 'streams', 'expenses', 'projects', 'isSyntheticSample']);
  for (const k of Object.keys(sc)) if (!allowed.has(k)) errors.push({ path: `$.scenario.${k}`, code: 'unknownKey' });

  const presetCheck = parseField(FIELD_BY_KEY.preset, typeof sc.preset === 'string' ? sc.preset : '');
  if (!presetCheck.ok) {
    errors.push({ path: '$.scenario.preset', code: 'format' });
    return { ok: false, errors };
  }
  const state = defaultState(presetCheck.value);
  for (const f of FIELDS) {
    const v = sc[f.key];
    const path = `$.scenario.${f.key}`;
    if (v === undefined) {
      // priorAgiOver150k was added after the first v1 files, so absence means false.
      if (f.key !== 'priorAgiOver150k') errors.push({ path, code: 'missing' });
      continue;
    }
    let r;
    if (f.kind === 'bool') r = typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, code: 'type' };
    else if (f.kind === 'enum') r = typeof v === 'string' ? parseField(f, v) : { ok: false, code: 'type' };
    else {
      const t = asDecimalText(v);
      r = t === null ? { ok: false, code: 'type' } : parseField(f, t);
    }
    if (r.ok) state[f.key] = r.value;
    else errors.push({ path, code: r.code });
  }
  if (sc.isSyntheticSample !== undefined && typeof sc.isSyntheticSample !== 'boolean') errors.push({ path: '$.scenario.isSyntheticSample', code: 'type' });
  const preset = getPreset(state.preset);
  for (const [key, rows] of [['streams', preset.streams], ['expenses', preset.expenses]]) {
    const arr = sc[key];
    if (!Array.isArray(arr) || arr.length !== rows.length) { errors.push({ path: `$.scenario.${key}`, code: 'shape' }); continue; }
    arr.forEach((row, i) => {
      const parsed = parseRowValues(row, `$.scenario.${key}[${i}]`, errors);
      if (parsed) state[key][i] = parsed;
    });
  }
  const pj = sc.projects;
  if (!Array.isArray(pj) || pj.length > MAX_PROJECTS) errors.push({ path: '$.scenario.projects', code: 'shape' });
  else {
    state.projects = [];
    pj.forEach((p, i) => {
      const path = `$.scenario.projects[${i}]`;
      if (!isPlainObject(p) || Object.keys(p).some((k) => !['name', 'fee', 'estHours', 'actualHours', 'sampleKey'].includes(k))) { errors.push({ path, code: 'shape' }); return; }
      const name = typeof p.name === 'string' ? cleanName(p.name) : '';
      if (!name) { errors.push({ path: `${path}.name`, code: 'empty' }); return; }
      let bad = false;
      const item = { name };
      for (const k of ['fee', 'estHours', 'actualHours']) {
        const t = asDecimalText(p[k]);
        const r = t === null ? { ok: false, code: 'type' } : parseDecimal(t, PROJECT_SPECS[k]);
        if (r.ok) item[k] = r.value;
        else {
          bad = true;
          errors.push({ path: `${path}.${k}`, code: r.code });
        }
      }
      if (p.sampleKey !== undefined) {
        if (typeof p.sampleKey === 'string' && SAMPLE_KEY_RE.test(p.sampleKey)) item.sampleKey = p.sampleKey;
        else {
          bad = true;
          errors.push({ path: `${path}.sampleKey`, code: typeof p.sampleKey === 'string' ? 'format' : 'type' });
        }
      }
      if (!bad) state.projects.push(item);
    });
  }
  inferSampleKeys(state.preset, state.projects);
  localizeSampleProjects(state, state.lang);
  // Importing is user data even when the file happens to contain the sample values.
  state.isSyntheticSample = false;
  return errors.length ? { ok: false, errors } : { ok: true, state };
}
