// HustleLedger page controller. Builds the DOM with textContent only (charts are escaped SVG
// strings), keeps every valid edit in the URL hash, and never sends anything off the page.

import { t, money, pct, num, isoDate, DICT } from './i18n.mjs';
import { SOURCES } from './tax-engine.mjs';
import { compute, sumCents } from './model.mjs';
import { PRESETS, getPreset, STATE_CODES } from './presets.mjs';
import {
  FIELD_BY_KEY, CELL_SPEC, PROJECT_SPECS, MAX_PROJECTS, parseField, parseDecimal, plainDecimal,
  serializeHash, parseHash, defaultState, cleanName, localizeSampleProjects
} from './state.mjs';
import { toCsv, exportScenario, importScenario, buildCsvRows, stressRunwayText } from './export.mjs';
import { cashflowChart, runwayChart } from './charts.mjs';
import { runSelfTest } from './selftest.mjs';

const $ = (id) => document.getElementById(id);
let state;
let results;
let currentTab = 'taxes';
let judgeDemoActive = false;
const invalid = new Set();
const TABS = ['taxes', 'cashflow', 'stress', 'pricing', 'projects', 'data'];
const markUserEdit = () => { state.isSyntheticSample = false; };

// ---------- tiny DOM helper ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') el.textContent = v;
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = Boolean(v);
    else if (k === 'disabled') el.disabled = Boolean(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const L = (key, params) => t(state.lang, key, params);
const $m = (n, dp = 0) => money(state.lang, n, dp);

// ---------- form fields ----------
function fieldError(code, spec) {
  return L(`err.${code}`, { dp: spec.dp, min: num(state.lang, spec.min, 4), max: num(state.lang, spec.max, 4) });
}

function numField(key, labelKey, extra = {}) {
  const f = FIELD_BY_KEY[key];
  const id = `f-${key}`;
  return h('div', { class: 'field' },
    h('label', { for: id, id: `${id}-lbl`, text: L(labelKey) }),
    h('input', {
      id, type: 'text', inputmode: f.dp > 0 ? 'decimal' : 'numeric', autocomplete: 'off', spellcheck: 'false',
      'data-field': key, value: plainDecimal(state[key], f.dp), 'aria-describedby': `${id}-err`, disabled: extra.disabled
    }),
    h('p', { class: 'err', id: `${id}-err`, hidden: true }));
}

function radioGroup(key, legendKey, options) {
  return h('fieldset', { class: 'choice' },
    h('legend', { text: L(legendKey) }),
    options.map(([value, labelKey, spanId]) => h('label', { class: 'opt' },
      h('input', { type: 'radio', name: `r-${key}`, value, 'data-enum': key, checked: state[key] === value }),
      h('span', { id: spanId, text: L(labelKey) }))));
}

function checkField(key, labelKey) {
  return h('label', { class: 'opt check' },
    h('input', { type: 'checkbox', id: `f-${key}`, 'data-bool': key, checked: state[key] }),
    h('span', { text: L(labelKey) }));
}

function selectField(key, labelKey, options) {
  const id = `f-${key}`;
  return h('div', { class: 'field' },
    h('label', { for: id, text: L(labelKey) }),
    h('select', { id, 'data-enum': key }, options.map(([v, text]) => h('option', { value: v, text, selected: state[key] === v ? 'selected' : null }))));
}

function card(titleKey, ...children) {
  return h('section', { class: 'card' }, titleKey ? h('h3', { class: 'card-title', text: L(titleKey) }) : null, ...children);
}

function scroller(labelKey, table) {
  return h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': L(labelKey) }, table);
}

// ---------- shell ----------
function buildShell(focusSelector) {
  const lang = state.lang;
  document.documentElement.lang = lang;
  document.title = L('doc.title');
  $('skip-link').textContent = L('skip');
  $('app-title').textContent = L('app.title');
  $('lang-group').setAttribute('aria-label', L('lang.label'));
  for (const b of document.querySelectorAll('[data-lang]')) {
    b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    b.setAttribute('aria-label', L(`lang.${b.dataset.lang}`));
  }
  $('btn-selftest').textContent = L('btn.selftest');
  $('btn-print').textContent = L('btn.print');
  $('hero-framing').textContent = L('hero.framing');
  $('judge-demo-title').textContent = L('judge.title');
  $('btn-judge-demo').textContent = L('judge.button');
  $('judge-demo-metrics').setAttribute('aria-label', L('judge.metrics'));
  if (!judgeDemoActive) {
    $('judge-demo-status').textContent = L('judge.ready');
    $('judge-demo-verdict').textContent = '';
    $('judge-demo-metrics').replaceChildren();
  }
  $('presets-title').textContent = L('presets.title');
  $('kpi-title').textContent = L('kpi.title');
  $('disclaimer').textContent = L('disclaimer');
  $('selftest-title').textContent = L('self.title');
  $('selftest-close').textContent = L('self.close');
  $('tabbar').setAttribute('aria-label', L('tabs.label'));

  $('preset-grid').replaceChildren(...PRESETS.map((p) => h('label', { class: 'preset-card' },
    h('input', { type: 'radio', name: 'preset', value: p.id, 'data-preset': p.id, checked: state.preset === p.id }),
    h('span', { class: 'preset-name', text: L(`preset.${p.id}.name`) }),
    h('span', { class: 'preset-badge', text: L('presets.badge') }),
    h('span', { class: 'preset-desc', text: L(`preset.${p.id}.desc`) }))));

  $('kpi-grid').replaceChildren(...['perPayout', 'businessTax', 'draw', 'runway', 'minRate'].map((k) => h('div', { class: 'kpi', id: `kpi-${k}` },
    h('span', { class: 'kpi-label', text: L(`kpi.${k}`) }),
    h('span', { class: 'kpi-value', id: `kpi-${k}-v` }))));

  $('tabbar').replaceChildren(...TABS.map((id) => h('button', {
    type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': `panel-${id}`,
    'aria-selected': String(id === currentTab), tabindex: id === currentTab ? '0' : '-1', text: L(`tab.${id}`)
  })));

  $('panels').replaceChildren(buildTaxes(), buildCashflow(), buildStress(), buildPricing(), buildProjects(), buildData());
  for (const id of TABS) $(`panel-${id}`).hidden = id !== currentTab;
  syncDisabled();
  if (focusSelector) document.querySelector(focusSelector)?.focus();
}

function panel(id, ...children) {
  return h('section', { class: 'panel', id: `panel-${id}`, role: 'tabpanel', 'aria-labelledby': `tab-${id}`, tabindex: '0' }, ...children);
}

function buildTaxes() {
  return panel('taxes', h('div', { class: 'split' },
    h('form', { class: 'card form', novalidate: true, 'aria-labelledby': 'tax-inputs-h' },
      h('h3', { class: 'card-title', id: 'tax-inputs-h', text: L('tax.inputs') }),
      radioGroup('filingStatus', 'tax.filing', [['dependent', 'tax.filing.dependent'], ['single', 'tax.filing.single']]),
      selectField('stateCode', 'tax.state', STATE_CODES.map((c) => [c, L(`tax.state.${c}`)])),
      numField('stateRatePct', 'tax.stateRate'),
      numField('w2Wages', 'tax.w2'),
      numField('w2Withholding', 'tax.withholding'),
      h('p', { class: 'note', text: L('tax.w2Note') }),
      numField('unearnedIncome', 'tax.unearned'),
      checkField('priorYearKnown', 'tax.priorKnown'),
      numField('priorYearTax', 'tax.prior'),
      checkField('priorAgiOver150k', 'tax.priorAgi'),
      checkField('qbi', 'tax.qbi')),
    h('div', { class: 'stack' },
      h('section', { class: 'card callout', id: 'tax-callout' },
        h('p', { class: 'callout-big', id: 'tax-perpayout' }),
        h('p', { class: 'callout-why', id: 'tax-perpayout-why' })),
      card('tax.results', h('table', { class: 'lines', id: 'tax-table' }), h('p', { class: 'note', id: 'tax-nose', hidden: true })),
      card('tax.quarterly',
        h('p', { id: 'q-threshold' }), h('p', { id: 'q-required' }), h('p', { class: 'note', id: 'q-balance' }),
        scroller('tax.quarterly', h('table', { class: 'grid-table', id: 'q-table' })),
        h('p', { class: 'note', text: L('tax.vaultNote') })),
      h('section', { class: 'card' },
        h('details', {}, h('summary', { text: L('tax.how') }), h('ol', { class: 'how' }, [1, 2, 3, 4, 5, 6, 7].map((i) => h('li', { text: L(`tax.how.${i}`) })))),
        h('details', {}, h('summary', { text: L('tax.notModeled') }), h('ul', { class: 'how' }, [1, 2, 3, 4, 5].map((i) => h('li', { text: L(`tax.nm.${i}`) })))),
        h('details', {}, h('summary', { text: L('tax.sources') }), h('ul', { class: 'how' }, SOURCES.map((s) => h('li', {}, h('a', { href: s.url, rel: 'noopener noreferrer', target: '_blank', lang: 'en', text: s.label })))))))));
}

function buildCashflow() {
  const preset = getPreset(state.preset);
  const months = Array.from({ length: 12 }, (_, m) => L(`month.${m}`));
  const head = h('tr', {}, h('th', { scope: 'col', text: L('cf.grid.row') }), months.map((m) => h('th', { scope: 'col', text: m })), h('th', { scope: 'col', text: L('cf.grid.total') }));
  const rows = [];
  const section = (labelKey) => h('tr', { class: 'grid-section' }, h('th', { scope: 'rowgroup', colspan: '14', text: L(labelKey) }));
  const rowFor = (kind, i, nameKey) => h('tr', {},
    h('th', { scope: 'row', text: L(nameKey) }),
    state[kind][i].map((v, m) => h('td', {}, h('input', {
      type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'cell', id: `c-${kind}-${i}-${m}`,
      'data-cell': `${kind}:${i}:${m}`, value: plainDecimal(v, 2), 'aria-label': `${L(nameKey)}, ${L(`monthLong.${m}`)}`
    }))),
    h('td', { class: 'num total', id: `t-${kind}-${i}` }));
  rows.push(section('cf.grid.income'));
  preset.streams.forEach((s, i) => rows.push(rowFor('streams', i, `stream.${s.id}`)));
  rows.push(section('cf.grid.expenses'));
  preset.expenses.forEach((e, i) => rows.push(rowFor('expenses', i, `expense.${e.id}`)));
  for (const [id, key] of [['inc', 'cf.grid.totalIncome'], ['exp', 'cf.grid.totalExpense'], ['pro', 'cf.grid.profit']]) {
    rows.push(h('tr', { class: 'sum-row' }, h('th', { scope: 'row', text: L(key) }), months.map((_, m) => h('td', { class: 'num', id: `s-${id}-${m}` })), h('td', { class: 'num total', id: `s-${id}-y` })));
  }
  return panel('cashflow',
    h('div', { class: 'split' },
      h('form', { class: 'card form', novalidate: true },
        h('h3', { class: 'card-title', text: L('cf.settings') }),
        radioGroup('setAsideMode', 'cf.setAsideMode', [['auto', 'cf.setAsideMode.auto', 'lbl-am-auto'], ['manual', 'cf.setAsideMode.manual']]),
        numField('setAsidePct', 'cf.setAsidePct'),
        numField('startingBuffer', 'cf.startingBuffer'),
        numField('bufferMonths', 'cf.bufferMonths'),
        numField('reinvestPct', 'cf.reinvestPct'),
        radioGroup('drawMode', 'cf.drawMode', [['auto', 'cf.drawMode.auto', 'lbl-dm-auto'], ['fixed', 'cf.drawMode.fixed']]),
        numField('fixedDraw', 'cf.fixedDraw')),
      h('div', { class: 'stack' },
        card('cf.buckets', h('div', { class: 'buckets', id: 'buckets' }), h('h4', { class: 'mini-title', text: L('alloc.title') }), h('div', { id: 'alloc' })),
        card('cf.chart', h('div', { class: 'chart-wrap', id: 'cf-chart-wrap' })),
        h('p', { class: 'warn', id: 'cf-warn', role: 'status', hidden: true }))),
    card('cf.schedule', scroller('cf.schedule', h('table', { class: 'grid-table sched' }, h('thead', {}, head), h('tbody', {}, rows))),
      h('p', { class: 'err shared', id: 'sched-err', role: 'status', hidden: true })),
    card('cf.ledger', scroller('cf.ledger', h('table', { class: 'grid-table', id: 'ledger' }))));
}

function buildStress() {
  return panel('stress', h('div', { class: 'split' },
    h('form', { class: 'card form', novalidate: true },
      h('h3', { class: 'card-title', text: L('st.settings') }),
      radioGroup('stressMode', 'st.mode', [['top', 'st.mode.top'], ['zero', 'st.mode.zero']]),
      selectField('stressStart', 'st.start', Array.from({ length: 11 }, (_, m) => [m, L(`monthLong.${m}`)]))),
    h('div', { class: 'stack' },
      h('section', { class: 'card callout', id: 'st-callout' },
        h('p', { class: 'callout-label', text: L('st.runway') }),
        h('p', { class: 'callout-big' }, h('span', { id: 'st-runway' }), ' ', h('span', { class: 'pill', id: 'st-status' }))),
      card(null, h('dl', { class: 'facts', id: 'st-facts' })),
      card('st.actions', h('ul', { class: 'actions', id: 'st-actions' })),
      card('st.chart', h('div', { class: 'chart-wrap', id: 'rw-chart-wrap' })))));
}

function buildPricing() {
  return panel('pricing', h('div', { class: 'split' },
    h('form', { class: 'card form', novalidate: true },
      h('h3', { class: 'card-title', text: L('pr.inputs') }),
      numField('takeHomeGoal', 'pr.goal'), numField('billableHoursWeek', 'pr.billable'), numField('adminPct', 'pr.admin'),
      numField('overheadMonthly', 'pr.overhead'), numField('weeksOff', 'pr.weeksOff'), numField('currentRate', 'pr.current'),
      numField('minimumWage', 'pr.minWage'), numField('projectHours', 'pr.projectHours'), numField('scopeBufferPct', 'pr.scope')),
    h('div', { class: 'stack' },
      h('section', { class: 'card callout' },
        h('div', { class: 'duo' },
          h('div', {}, h('p', { class: 'callout-label', text: L('pr.minHourly') }), h('p', { class: 'callout-big', id: 'pr-min' })),
          h('div', {}, h('p', { class: 'callout-label', text: L('pr.minProject') }), h('p', { class: 'callout-big', id: 'pr-quote' })))),
      card('pr.results', h('dl', { class: 'facts', id: 'pr-facts' }), h('p', { class: 'note', text: L('pr.formula') })),
      h('div', { id: 'pr-warn', role: 'status' }),
      h('p', { class: 'note', text: L('pr.wageNote') }))));
}

function buildProjects() {
  const head = h('tr', {}, ['pj.name', 'pj.fee', 'pj.est', 'pj.act', 'pj.quoted', 'pj.real', 'pj.creep', 'pj.creepCost'].map((k) => h('th', { scope: 'col', text: L(k) })), h('th', { scope: 'col' }, h('span', { class: 'sr', text: L('pj.remove', { name: '' }).trim() })));
  const rows = state.projects.map((p, i) => {
    const inp = (k, spec) => h('td', {}, h('input', {
      type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'cell', id: `p-${i}-${k}`, 'data-pj': `${i}:${k}`,
      value: plainDecimal(p[k], spec.dp), 'aria-label': `${L(`pj.${k === 'fee' ? 'fee' : k === 'estHours' ? 'est' : 'act'}`)}, ${p.name}`
    }));
    return h('tr', { id: `pj-row-${i}` },
      h('td', {}, h('input', { type: 'text', class: 'cell name', id: `p-${i}-name`, 'data-pj': `${i}:name`, value: p.name, autocomplete: 'off', 'aria-label': `${L('pj.name')} ${i + 1}` })),
      inp('fee', PROJECT_SPECS.fee), inp('estHours', PROJECT_SPECS.estHours), inp('actualHours', PROJECT_SPECS.actualHours),
      h('td', { class: 'num', id: `p-${i}-quoted` }), h('td', { class: 'num', id: `p-${i}-real` }),
      h('td', { class: 'num', id: `p-${i}-creep` }), h('td', { class: 'num', id: `p-${i}-cost` }),
      h('td', {}, h('button', { type: 'button', class: 'btn btn-small', 'data-remove': i, 'aria-label': L('pj.remove', { name: p.name }), text: '×' })));
  });
  const foot = h('tr', { class: 'sum-row' }, h('th', { scope: 'row', text: L('pj.totals') }),
    ['fee', 'est', 'act', 'quoted', 'real', 'creep', 'cost'].map((k) => h('td', { class: 'num', id: `pt-${k}` })), h('td', {}));
  return panel('projects', card('pj.title',
    state.projects.length ? scroller('pj.title', h('table', { class: 'grid-table projects' }, h('thead', {}, head), h('tbody', {}, rows), h('tfoot', {}, foot))) : h('p', { class: 'note', text: L('pj.none') }),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn', id: 'pj-add', text: L('pj.add'), disabled: state.projects.length >= MAX_PROJECTS }),
      state.projects.length >= MAX_PROJECTS ? h('span', { class: 'note', text: L('pj.max') }) : null),
    h('p', { class: 'err shared', id: 'pj-err', role: 'status', hidden: true }),
    h('p', { class: 'warn', id: 'pj-warn', role: 'status', hidden: true })));
}

function buildData() {
  return panel('data', card('data.title',
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-ink', id: 'dl-csv', text: L('data.csv') }),
      h('button', { type: 'button', class: 'btn', id: 'dl-json', text: L('data.json') }),
      h('button', { type: 'button', class: 'btn', id: 'copy-link', text: L('data.link') }),
      h('button', { type: 'button', class: 'btn', id: 'reset', text: L('data.reset') })),
    h('div', { class: 'field' },
      h('label', { for: 'import-file', text: L('data.importLabel') }),
      h('input', { type: 'file', id: 'import-file', accept: 'application/json,.json' })),
    h('p', { class: 'note', text: L('data.linkNote') }),
    h('p', { id: 'data-status', role: 'status' })));
}

function syncDisabled() {
  const set = (key, dis) => { const el = $(`f-${key}`); if (el) el.disabled = dis; };
  set('stateRatePct', state.stateCode !== 'OTHER');
  set('priorYearTax', !state.priorYearKnown);
  set('priorAgiOver150k', !state.priorYearKnown);
  set('setAsidePct', state.setAsideMode === 'auto');
  set('fixedDraw', state.drawMode === 'auto');
}

// ---------- judge demo ----------
function judgeScenario() {
  const s = defaultState('tutoring', state.lang);
  s.filingStatus = 'single';
  s.stateCode = 'OTHER';
  s.stateRatePct = 3;
  s.w2Wages = 42000;
  s.w2Withholding = 3000;
  s.unearnedIncome = 0;
  s.priorYearKnown = false;
  s.priorYearTax = 0;
  s.priorAgiOver150k = false;
  s.qbi = true;
  s.setAsideMode = 'auto';
  s.streams = [
    [500, 550, 600, 650, 700, 350, 250, 250, 600, 700, 750, 650],
    [150, 200, 250, 350, 300, 0, 0, 0, 200, 300, 300, 150]
  ];
  s.isSyntheticSample = false;
  return s;
}

function renderJudgeDemo() {
  const status = $('judge-demo-status');
  const verdict = $('judge-demo-verdict');
  const metrics = $('judge-demo-metrics');
  if (!status || !verdict || !metrics) return;
  if (!judgeDemoActive) {
    status.textContent = L('judge.ready');
    verdict.textContent = '';
    metrics.replaceChildren();
    return;
  }
  const { tax } = results;
  const noQbiTax = compute({ ...state, qbi: false }).tax;
  const qbiSaved = Math.max(0, noQbiTax.federalTotal - tax.federalTotal);
  const perPayout = pct(state.lang, tax.perPayoutRecommendedPct / 100, 1);
  const first = tax.quarters[0];
  const rows = [
    ['judge.m.payout', perPayout],
    ['judge.m.se', $m(tax.seTax, 2)],
    ['judge.m.qbi', $m(qbiSaved, 2)],
    ['judge.m.es', $m(first.penaltySafe, 2)],
    ['judge.m.reserve', $m(first.reserve, 2)],
    ['judge.m.cliff', tax.owesSE ? L('judge.cliff.crossed', { ne: $m(tax.netEarningsSE, 2) }) : L('judge.cliff.clear')]
  ];
  metrics.replaceChildren(...rows.map(([key, value]) => h('div', { class: 'judge-demo__metric' },
    h('dt', { text: L(key) }), h('dd', { text: value }))));
  status.textContent = L('judge.done');
  verdict.textContent = L(tax.estimatesRequired ? 'judge.verdict.required' : 'judge.verdict.reserve', {
    pct: perPayout, tax: $m(tax.businessTax, 2), saved: $m(qbiSaved, 2), reserve: $m(first.reserve, 2)
  });
}

function runJudgeDemo() {
  judgeDemoActive = true;
  state = judgeScenario();
  invalid.clear();
  currentTab = 'taxes';
  buildShell('#btn-judge-demo');
  refresh();
}

// ---------- refresh (outputs only) ----------
function setText(id, text) { const el = $(id); if (el) el.textContent = text; }

function refresh() {
  results = compute(state);
  const { tax, cf, pricing, projects } = results;
  const lang = state.lang;
  const runwayText = stressRunwayText(lang, cf);

  setText('kpi-perPayout-v', pct(lang, tax.perPayoutRecommendedPct / 100, 1));
  setText('kpi-businessTax-v', $m(tax.businessTax));
  setText('kpi-draw-v', $m(cf.draw));
  setText('kpi-runway-v', runwayText);
  setText('kpi-minRate-v', pricing.minHourly === null ? L('pj.na') : $m(pricing.minHourly, 2));
  $('kpi-runway').dataset.status = cf.stress.status;

  // Taxes
  setText('tax-perpayout', L('tax.perPayout', { pct: pct(lang, tax.perPayoutRecommendedPct / 100, 1) }));
  setText('tax-perpayout-why', L('tax.perPayoutWhy', { tax: $m(tax.businessTax, 2), gross: $m(tax.grossReceipts, 2), exact: pct(lang, tax.perPayoutPct / 100, 2) }));
  const lines = [
    ['tax.line.gross', tax.grossReceipts], ['tax.line.expenses', -tax.expenses], ['tax.line.profit', tax.netProfit, 'strong'],
    ['tax.line.ne', tax.netEarningsSE], ['tax.line.ss', tax.ssTax], ['tax.line.medicare', tax.medicareTax],
    ['tax.line.addl', tax.addlMedicare],
    ['tax.line.se', tax.seTax, 'strong'], ['tax.line.half', -tax.deductibleHalfSE],
    ['tax.line.agi', tax.agi], ['tax.line.std', -tax.standardDeduction],
    state.qbi ? ['tax.line.qbi', -tax.qbiDeduction] : null,
    ['tax.line.ti', tax.taxableIncome], ['tax.line.income', tax.incomeTax], ['tax.line.federal', tax.federalTotal, 'strong'],
    ['tax.line.state', tax.stateTax], ['tax.line.withholding', -tax.withholding], ['tax.line.due', tax.balanceDue, 'strong']
  ].filter(Boolean);
  $('tax-table').replaceChildren(h('tbody', {}, lines.map(([k, v, cls]) => h('tr', { class: cls || null }, h('th', { scope: 'row', text: L(k) }), h('td', { class: 'num', text: $m(v, 2) })))));
  const nose = $('tax-nose');
  nose.hidden = tax.owesSE || tax.netProfit <= 0;
  nose.textContent = L('tax.noSE', { ne: $m(tax.netEarningsSE, 2) });
  setText('q-threshold', L(tax.meetsThreshold ? 'tax.threshold.over' : 'tax.threshold.under', { due: $m(Math.max(0, tax.balanceDue), 2) }));
  const requiredKey = tax.priorYearTax === null ? 'tax.required.yes.noPrior' : 'tax.required.yes.prior';
  setText('q-required', tax.estimatesRequired ? L(requiredKey, { req: $m(tax.requiredAnnualPayment - tax.withholding, 2), priorPct: pct(lang, tax.priorYearSafeHarborPct / 100, 0) })
    : tax.meetsThreshold && tax.priorYearTax === 0 ? L('tax.required.priorZero') : L('tax.required.no'));
  setText('q-balance', L('tax.q.balance', { federal: $m(tax.federalTotal, 2), withholding: $m(tax.withholding, 2), due: $m(tax.balanceDue, 2) }));
  const vaultPays = [...cf.buckets.tax.payments, cf.buckets.tax.dueJan15];
  $('q-table').replaceChildren(
    h('thead', {}, h('tr', {}, ['tax.q.col.q', 'tax.q.col.due', 'tax.q.col.safe', 'tax.q.col.reserve', 'tax.q.col.vault'].map((k) => h('th', { scope: 'col', text: L(k) })))),
    h('tbody', {}, tax.quarters.map((q, i) => h('tr', {},
      h('th', { scope: 'row', text: L('q.label', { q: q.q }) }), h('td', { text: isoDate(lang, q.due) }),
      h('td', { class: 'num', text: $m(q.penaltySafe, 2) }), h('td', { class: 'num', text: $m(q.reserve, 2) }), h('td', { class: 'num', text: $m(vaultPays[i], 2) })))));

  // Cash flow
  setText('lbl-am-auto', L('cf.setAsideMode.auto', { pct: pct(lang, results.autoPct / 100, 2) }));
  setText('lbl-dm-auto', L('cf.drawMode.auto', { draw: $m(cf.autoDraw) }));
  const totals = { inc: Array(12).fill(0), exp: Array(12).fill(0) };
  for (const kind of ['streams', 'expenses']) {
    state[kind].forEach((row, i) => {
      setText(`t-${kind}-${i}`, $m(sumCents(row)));
      row.forEach((v, m) => { totals[kind === 'streams' ? 'inc' : 'exp'][m] += Math.round(v * 100); });
    });
  }
  for (let m = 0; m < 12; m += 1) {
    setText(`s-inc-${m}`, $m(totals.inc[m] / 100));
    setText(`s-exp-${m}`, $m(totals.exp[m] / 100));
    setText(`s-pro-${m}`, $m((totals.inc[m] - totals.exp[m]) / 100));
  }
  setText('s-inc-y', $m(cf.totals.income));
  setText('s-exp-y', $m(cf.totals.expense));
  setText('s-pro-y', $m(cf.totals.profit));
  const b = cf.buckets;
  const bucket = (cls, titleKey, rows) => h('div', { class: `bucket ${cls}` }, h('h4', { class: 'bucket-title', text: L(titleKey) }),
    h('dl', {}, rows.map(([k, v, p]) => [h('dt', { text: L(k, p) }), h('dd', { class: 'num', text: v })])));
  $('buckets').replaceChildren(
    bucket('b-tax', 'bucket.tax', [['bucket.tax.set', $m(b.tax.setAside)], ['bucket.tax.paid', $m(b.tax.paid)], ['bucket.tax.jan', $m(b.tax.dueJan15)]]),
    bucket('b-buffer', 'bucket.buffer', [['bucket.buffer.start', $m(b.buffer.start)], ['bucket.buffer.end', $m(b.buffer.end)],
      ['bucket.buffer.target', $m(b.buffer.target), { months: num(lang, state.bufferMonths, 1), need: $m(cf.need) }], ['bucket.buffer.lowest', $m(b.buffer.lowest)]]),
    bucket('b-op', 'bucket.operating', [['bucket.op.draw', $m(cf.draw)], ['bucket.op.draws', $m(b.operating.draws)], ['bucket.op.reinvest', $m(b.operating.reinvest)], ['bucket.op.bonus', $m(b.operating.bonus)]]));
  renderAllocation($('alloc'), cf);
  const warn = $('cf-warn');
  const msgs = [];
  if (cf.shortfallMonths) msgs.push(L('cf.shortfall', { n: cf.shortfallMonths }));
  if (cf.deficitMonths) msgs.push(L('cf.deficit', { n: cf.deficitMonths }));
  warn.hidden = msgs.length === 0;
  warn.textContent = msgs.join(' ');
  const cols = ['month', 'income', 'expense', 'profit', 'taxSet', 'taxPaid', 'draw', 'skim', 'buffer'];
  $('ledger').replaceChildren(
    h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col', text: L(`ledger.${c}`) })))),
    h('tbody', {}, cf.months.map((x, m) => h('tr', {}, h('th', { scope: 'row', text: L(`month.${m}`) }),
      [x.income, x.expense, x.profit, x.taxSet, x.taxPaid, x.draw, x.reinvest + x.bonus, x.buffer].map((v) => h('td', { class: v < 0 ? 'num neg' : 'num', text: $m(v) }))))));

  // Stress
  const st = cf.stress;
  setText('st-runway', runwayText);
  setText('st-status', L(`st.status.${st.status}`));
  $('st-status').dataset.status = st.status;
  const lostLine = st.mode === 'top' ? L(`stream.${getPreset(state.preset).streams[st.topIndex].id}`) : L('st.mode.zero');
  const facts = [
    ['st.removedLine', lostLine], ['st.removed', $m(st.removed)], ['st.bufferAt', $m(st.bufferAtPause)], ['st.burn', $m(st.avgBurn)],
    ['st.threshold', $m(st.threshold)], ['st.actionMonth', st.actionMonth < 0 ? L('st.never') : L(`monthLong.${st.actionMonth}`)],
    ['st.cashOutMonth', st.cashOutMonth < 0 ? L('st.never') : L(`monthLong.${st.cashOutMonth}`)],
    ['st.shortfall', $m(st.shortfall)], ['st.safeDraw', $m(st.safeDraw)]
  ];
  $('st-facts').replaceChildren(...facts.flatMap(([k, v]) => [h('dt', { text: L(k) }), h('dd', { class: 'num', text: v })]));
  $('st-actions').replaceChildren(...stressActions(cf).map((s) => h('li', { text: s })));

  // Pricing
  setText('pr-min', pricing.minHourly === null ? L('pj.na') : $m(pricing.minHourly, 2));
  setText('pr-quote', pricing.minProjectQuote === null ? L('pj.na') : $m(pricing.minProjectQuote));
  $('pr-facts').replaceChildren(...[
    ['pr.setAside', pct(lang, results.setAsidePct / 100, 2)], ['pr.revenue', pricing.revenueNeeded === null ? L('pj.na') : $m(pricing.revenueNeeded, 2)],
    ['pr.billableMonth', num(lang, pricing.billableHoursMonth, 2)], ['pr.totalMonth', num(lang, pricing.totalHoursMonth, 2)],
    ['pr.takeHome', $m(pricing.currentTakeHome, 2)], ['pr.effective', $m(pricing.effectiveHourly, 2)]
  ].flatMap(([k, v]) => [h('dt', { text: L(k) }), h('dd', { class: 'num', text: v })]));
  const pw = [];
  if (pricing.reserveInfeasible) pw.push(['warn', L('pr.invalidReserve')]);
  else if (!pricing.valid) pw.push(['warn', L('pr.invalid')]);
  else {
    if (pricing.belowMinimumWage) pw.push(['warn', L('pr.warn.wage', { rate: $m(state.currentRate, 2), eff: $m(pricing.effectiveHourly, 2), wage: $m(state.minimumWage, 2) })]);
    if (pricing.belowMinimumRate) pw.push(['warn', L('pr.warn.rate', { rate: $m(state.currentRate, 2), min: $m(pricing.minHourly, 2) })]);
    if (!pw.length) pw.push(['ok', L('pr.ok')]);
  }
  $('pr-warn').replaceChildren(...pw.map(([cls, text]) => h('p', { class: cls, text })));

  // Projects
  projects.rows.forEach((r, i) => {
    setText(`p-${i}-quoted`, r.quotedRate === null ? L('pj.na') : $m(r.quotedRate, 2));
    setText(`p-${i}-real`, r.effectiveRate === null ? L('pj.na') : $m(r.effectiveRate, 2));
    setText(`p-${i}-creep`, r.creepPct === null ? L('pj.na') : `${num(lang, r.creepHours, 2)} h (${num(lang, r.creepPct, 1)}%)`);
    setText(`p-${i}-cost`, $m(r.creepCost, 2));
    $(`pj-row-${i}`)?.classList.toggle('below', r.belowMinimum);
  });
  if (state.projects.length) {
    const pt = projects.totals;
    setText('pt-fee', $m(pt.fee, 2)); setText('pt-est', num(lang, pt.estHours, 2)); setText('pt-act', num(lang, pt.actualHours, 2));
    setText('pt-quoted', ''); setText('pt-real', pt.effectiveRate === null ? L('pj.na') : $m(pt.effectiveRate, 2));
    setText('pt-creep', `${num(lang, pt.creepHours, 2)} h`); setText('pt-cost', $m(pt.creepCost, 2));
  }
  const pjw = $('pj-warn');
  pjw.hidden = projects.totals.belowMinimumCount === 0;
  pjw.textContent = `${L('pj.below')} (${projects.rows.filter((r) => r.belowMinimum).map((r) => r.name).join(', ')})`;

  renderJudgeDemo();
  renderCharts();
  renderPrint();
  writeHash();
}

function stressActions(cf) {
  const st = cf.stress;
  const out = [];
  if (st.cashOut) out.push(L('st.action.cashout', { month: L(`monthLong.${st.cashOutMonth}`) }));
  if (st.status === 'steady') out.push(L('st.action.steady'));
  if (st.drawCut > 0) out.push(L('st.action.cut', { cut: $m(st.drawCut), safe: $m(st.safeDraw) }));
  if (st.status !== 'steady') out.push(L('st.action.reinvest', { threshold: $m(st.threshold) }));
  out.push(L('st.action.chase'), L('st.action.vault'));
  return out;
}

function renderAllocation(host, cf) {
  const a = cf.allocation;
  if (cf.totals.profit <= 0) { host.replaceChildren(h('p', { class: 'note', text: L('alloc.loss') })); return; }
  const parts = [['tax', a.tax], ['buffer', a.buffer], ['owner', a.owner], ['reinvest', a.reinvest]];
  const positive = parts.filter(([, v]) => v > 0);
  const total = positive.reduce((s, [, v]) => s + v, 0) || 1;
  const bar = h('div', { class: 'alloc-bar', 'aria-hidden': 'true' }, positive.map(([k, v]) => {
    const seg = h('span', { class: `seg-${k}` });
    seg.style.width = `${((v / total) * 100).toFixed(2)}%`;
    return seg;
  }));
  const legend = h('ul', { class: 'alloc-legend' }, parts.map(([k, v]) => h('li', {},
    h('span', { class: `sw seg-${k}`, 'aria-hidden': 'true' }), h('span', { text: L(`alloc.${k}`) }), h('span', { class: 'num', text: $m(v) }))));
  host.replaceChildren(bar, legend);
}

function chartWidth(id, fallback = 720) {
  const el = $(id);
  const w = el ? el.clientWidth : 0;
  return w > 0 ? w : fallback;
}

function renderCharts() {
  const { cf } = results;
  const cfWrap = $('cf-chart-wrap');
  if (cfWrap && !cfWrap.closest('[hidden]')) cfWrap.innerHTML = cashflowChart({ lang: state.lang, months: cf.months, width: chartWidth('cf-chart-wrap') });
  const rwWrap = $('rw-chart-wrap');
  if (rwWrap && !rwWrap.closest('[hidden]')) {
    rwWrap.innerHTML = runwayChart({ lang: state.lang, baseline: cf.months.map((x) => x.buffer), stressed: cf.stress.buffers, threshold: cf.stress.threshold, start: cf.stress.start, width: chartWidth('rw-chart-wrap') });
  }
}

// ---------- print sheet ----------
function renderPrint() {
  const { tax, cf, pricing } = results;
  const lang = state.lang;
  const st = cf.stress;
  const dl = (rows) => h('dl', { class: 'ps-dl' }, rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'num', text: v })]));
  const vaultPays = [...cf.buckets.tax.payments, cf.buckets.tax.dueJan15];
  const charts = h('div', { class: 'ps-charts' });
  charts.innerHTML = cashflowChart({ lang, months: cf.months, width: 340, id: 'ps-cf' }) +
    runwayChart({ lang, baseline: cf.months.map((x) => x.buffer), stressed: st.buffers, threshold: st.threshold, start: st.start, width: 340, id: 'ps-rw' });
  $('print-sheet').replaceChildren(
    h('header', { class: 'ps-head' }, h('h1', { text: L('print.title') }), h('p', { class: 'ps-year', text: L('tax.year') })),
    h('div', { class: 'ps-grid' },
      h('section', {}, h('h2', { text: L('print.keys') }), dl([
        [L('print.profile'), L(`preset.${state.preset}.name`)],
        [L('kpi.perPayout'), pct(lang, tax.perPayoutRecommendedPct / 100, 1)],
        [L('kpi.businessTax'), $m(tax.businessTax, 2)],
        [L('tax.line.federal'), $m(tax.federalTotal, 2)],
        [L('kpi.draw'), $m(cf.draw)],
        [L('pr.minHourly'), pricing.minHourly === null ? L('pj.na') : $m(pricing.minHourly, 2)],
        [L('pr.minProject'), pricing.minProjectQuote === null ? L('pj.na') : $m(pricing.minProjectQuote)],
        [L('pr.revenue'), pricing.revenueNeeded === null ? L('pj.na') : $m(pricing.revenueNeeded, 2)]
      ])),
      h('section', {}, h('h2', { text: L('print.buckets') }), dl([
        [L('bucket.tax'), $m(cf.buckets.tax.setAside)],
        [L('bucket.buffer'), `${$m(cf.buckets.buffer.start)} → ${$m(cf.buckets.buffer.end)}`],
        [L('bucket.op.draws'), $m(cf.buckets.operating.draws)],
        [L('bucket.op.reinvest'), $m(cf.buckets.operating.reinvest)],
        [L('bucket.op.bonus'), $m(cf.buckets.operating.bonus)]
      ])),
      h('section', { class: 'ps-wide' }, h('h2', { text: L('print.quarterly') }),
        h('table', { class: 'ps-table' },
          h('thead', {}, h('tr', {}, ['tax.q.col.q', 'tax.q.col.due', 'tax.q.col.safe', 'tax.q.col.reserve', 'tax.q.col.vault'].map((k) => h('th', { text: L(k) })))),
          h('tbody', {}, tax.quarters.map((q, i) => h('tr', {}, h('td', { text: L('q.label', { q: q.q }) }), h('td', { text: isoDate(lang, q.due) }),
            h('td', { class: 'num', text: $m(q.penaltySafe, 2) }), h('td', { class: 'num', text: $m(q.reserve, 2) }), h('td', { class: 'num', text: $m(vaultPays[i], 2) })))))),
      h('section', {}, h('h2', { text: L('print.stress') }), dl([
        [L('print.status'), L(`st.status.${st.status}`)],
        [L('st.runway'), stressRunwayText(lang, cf)],
        [L('st.bufferAt'), $m(st.bufferAtPause)],
        [L('st.burn'), $m(st.avgBurn)],
        [L('st.threshold'), $m(st.threshold)],
        [L('st.safeDraw'), $m(st.safeDraw)]
      ])),
      h('section', {}, h('h2', { text: L('st.actions') }), h('ul', { class: 'ps-actions' }, stressActions(cf).slice(0, 3).map((s) => h('li', { text: s })))),
      h('section', { class: 'ps-wide' }, charts)),
    h('p', { class: 'ps-foot', text: L(state.isSyntheticSample ? 'print.footer.sample' : 'print.footer.user') }));
}

// ---------- hash ----------
function writeHash() {
  const hash = serializeHash(state);
  if (location.hash !== hash) history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
}

// ---------- events ----------
function markField(el, errText) {
  const own = $(`${el.id}-err`);
  const host = el.closest('.card');
  const err = own || (host && host.querySelector('.err.shared'));
  if (errText) {
    el.setAttribute('aria-invalid', 'true');
    invalid.add(el.id);
    if (err) {
      err.hidden = false;
      err.textContent = own ? `${errText} ${L('err.kept')}` : `${el.getAttribute('aria-label')}. ${errText} ${L('err.kept')}`;
      if (!own) el.setAttribute('aria-describedby', err.id);
    }
  } else {
    el.removeAttribute('aria-invalid');
    invalid.delete(el.id);
    if (!own) el.removeAttribute('aria-describedby');
    if (err && (own || !host.querySelector('[aria-invalid="true"]'))) { err.hidden = true; err.textContent = ''; }
  }
}

function onInput(e) {
  const el = e.target;
  if (el.dataset.field) {
    const f = FIELD_BY_KEY[el.dataset.field];
    const r = parseField(f, el.value);
    if (!r.ok) return markField(el, fieldError(r.code, f));
    markField(el, null);
    markUserEdit();
    state[f.key] = r.value;
    refresh();
  } else if (el.dataset.cell) {
    const [kind, i, m] = el.dataset.cell.split(':');
    const r = parseDecimal(el.value, CELL_SPEC);
    if (!r.ok) return markField(el, fieldError(r.code, CELL_SPEC));
    markField(el, null);
    markUserEdit();
    state[kind][Number(i)][Number(m)] = r.value;
    refresh();
  } else if (el.dataset.pj) {
    const [i, k] = el.dataset.pj.split(':');
    const p = state.projects[Number(i)];
    if (!p) return;
    if (k === 'name') {
      const name = cleanName(el.value);
      if (!name) return markField(el, L('err.missing'));
      markField(el, null);
      p.name = name;
    } else {
      const r = parseDecimal(el.value, PROJECT_SPECS[k]);
      if (!r.ok) return markField(el, fieldError(r.code, PROJECT_SPECS[k]));
      markField(el, null);
      p[k] = r.value;
    }
    markUserEdit();
    refresh();
  }
}

function onChange(e) {
  const el = e.target;
  if (el.dataset.preset) {
    state = defaultState(el.dataset.preset, state.lang);
    invalid.clear();
    buildShell(`input[data-preset="${el.dataset.preset}"]`);
    refresh();
  } else if (el.dataset.enum) {
    const f = FIELD_BY_KEY[el.dataset.enum];
    const raw = el.value;
    const r = parseField(f, raw);
    if (!r.ok) return;
    markUserEdit();
    state[f.key] = r.value;
    syncDisabled();
    refresh();
  } else if (el.dataset.bool) {
    markUserEdit();
    state[el.dataset.bool] = el.checked;
    syncDisabled();
    refresh();
  } else if (el.id === 'import-file') {
    importFile(el);
  }
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const status = $('data-status');
  if (file.size > 262144) { status.textContent = L('data.importFailed', { n: 1, path: '$', reason: L('err.tooLarge') }); return; }
  const text = await file.text();
  const r = importScenario(text);
  if (!r.ok) {
    status.textContent = L('data.importFailed', { n: r.errors.length, path: r.errors[0].path, reason: L(`err.${r.errors[0].code}`) });
    status.className = 'warn';
    return;
  }
  state = r.state;
  invalid.clear();
  currentTab = 'data';
  buildShell('#import-file');
  refresh();
  $('data-status').textContent = L('data.imported');
}

function onClick(e) {
  const el = e.target.closest('button');
  if (!el) return;
  if (el.dataset.lang && el.dataset.lang !== state.lang) {
    state.lang = el.dataset.lang;
    // Stable sample keys translate untouched built-in names even after rows are deleted.
    localizeSampleProjects(state, state.lang);
    invalid.clear();
    buildShell(`[data-lang="${state.lang}"]`);
    refresh();
  } else if (el.getAttribute('role') === 'tab') {
    selectTab(el.id.replace('tab-', ''), false);
  } else if (el.id === 'pj-add' && state.projects.length < MAX_PROJECTS) {
    markUserEdit();
    state.projects.push({ name: L('pj.newName'), fee: 100, estHours: 4, actualHours: 0 });
    buildShell(`#p-${state.projects.length - 1}-name`);
    refresh();
  } else if (el.dataset.remove !== undefined) {
    markUserEdit();
    state.projects.splice(Number(el.dataset.remove), 1);
    buildShell(state.projects.length ? `#p-${Math.max(0, Number(el.dataset.remove) - 1)}-name` : '#pj-add');
    refresh();
  } else if (el.id === 'dl-csv') {
    download(`hustleledger-2026-${state.preset}-${state.lang}.csv`, toCsv(buildCsvRows(state, results)), 'text/csv;charset=utf-8');
  } else if (el.id === 'dl-json') {
    download(`hustleledger-2026-${state.preset}.json`, exportScenario(state), 'application/json');
  } else if (el.id === 'copy-link') {
    const status = $('data-status');
    status.className = '';
    Promise.resolve().then(() => navigator.clipboard.writeText(location.href))
      .then(() => { status.textContent = L('data.copied'); }, () => { status.textContent = L('data.copyFailed'); });
  } else if (el.id === 'reset') {
    state = defaultState(state.preset, state.lang);
    invalid.clear();
    buildShell('#reset');
    refresh();
  } else if (el.id === 'btn-print') {
    window.print();
  } else if (el.id === 'btn-judge-demo') {
    runJudgeDemo();
  } else if (el.id === 'btn-selftest') {
    openSelfTest();
  } else if (el.id === 'selftest-close') {
    $('selftest-dialog').close();
  }
}

function selectTab(id, focus) {
  currentTab = id;
  for (const tId of TABS) {
    const tab = $(`tab-${tId}`);
    tab.setAttribute('aria-selected', String(tId === id));
    tab.tabIndex = tId === id ? 0 : -1;
    $(`panel-${tId}`).hidden = tId !== id;
  }
  if (focus) $(`tab-${id}`).focus();
  renderCharts();
}

function activateSkipLink() {
  const main = $('main');
  main.focus({ preventScroll: false });
  main.scrollIntoView({ block: 'start' });
}

function onSkipClick(e) {
  e.preventDefault();
  activateSkipLink();
}

function onKeydown(e) {
  const el = e.target;
  if (el.id === 'skip-link' && e.key === 'Enter') {
    e.preventDefault();
    activateSkipLink();
    return;
  }
  if (el.getAttribute && el.getAttribute('role') === 'tab') {
    const i = TABS.indexOf(el.id.replace('tab-', ''));
    let next = null;
    if (e.key === 'ArrowRight') next = TABS[(i + 1) % TABS.length];
    else if (e.key === 'ArrowLeft') next = TABS[(i - 1 + TABS.length) % TABS.length];
    else if (e.key === 'Home') next = TABS[0];
    else if (e.key === 'End') next = TABS[TABS.length - 1];
    if (next) { e.preventDefault(); selectTab(next, true); }
  }
}

function openSelfTest() {
  const rows = runSelfTest();
  const failed = rows.filter((r) => !r.ok).length;
  document.documentElement.dataset.selftest = failed ? 'fail' : 'pass';
  $('selftest-summary').textContent = failed ? L('self.fail', { n: failed, total: rows.length }) : L('self.pass', { n: rows.length, total: rows.length });
  $('selftest-list').replaceChildren(...rows.map((r) => h('li', { class: r.ok ? 'ok' : 'bad' }, h('span', { class: 'mark', 'aria-hidden': 'true', text: r.ok ? '✓' : '✗' }), ` ${L(r.key, r.params)}`)));
  const dlg = $('selftest-dialog');
  if (!dlg.open) dlg.showModal();
}

function showLinkNotices(notices) {
  const el = $('link-notice');
  if (!notices.length) { el.hidden = true; return; }
  el.hidden = false;
  el.textContent = L('notice.link', { keys: [...new Set(notices.map((n) => n.key))].join(', ') });
}

let resizeQueued = false;
function onResize() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => { resizeQueued = false; if (results) renderCharts(); });
}

function boot() {
  const parsed = parseHash(location.hash);
  state = parsed.state;
  buildShell();
  refresh();
  showLinkNotices(parsed.notices);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);
  $('skip-link').addEventListener('click', onSkipClick);
  window.addEventListener('resize', onResize);
  window.addEventListener('beforeprint', () => renderPrint());
  $('selftest-dialog').addEventListener('close', () => $('btn-selftest').focus());
  document.documentElement.classList.add('is-ready');
  if (new URLSearchParams(location.search).get('selftest') === '1') openSelfTest();
}

boot();

export { DICT };
