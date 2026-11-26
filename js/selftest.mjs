// Deterministic in-page self-test. Runs the same hand-worked golden vectors as the Node suite,
// plus round-trip and safety invariants, and returns one row per check.

import { computeTax, incomeTaxFromSchedule } from './tax-engine.mjs';
import { computePricing } from './pricing-engine.mjs';
import { runCashflow } from './cashflow-engine.mjs';
import { TAX_GOLDEN, BRACKET_GOLDEN, PRICING_GOLDEN } from './golden.mjs';
import { serializeHash, parseHash, defaultState, parseDecimal, plainDecimal } from './state.mjs';
import { neutralizeCell, importScenario, exportScenario } from './export.mjs';
import { DICT } from './i18n.mjs';
import { PRESET_IDS } from './presets.mjs';

export function runSelfTest() {
  const rows = [];
  const check = (name, ok) => rows.push({ name, ok: Boolean(ok) });

  for (const g of TAX_GOLDEN) {
    const r = computeTax(g.input);
    check(`tax ${g.id}`, Object.entries(g.expect).every(([k, v]) => r[k] === v));
  }
  check('2026 bracket edges', BRACKET_GOLDEN.every(([ti, tax]) => incomeTaxFromSchedule(Math.round(ti * 100)) === Math.round(tax * 100)));
  const p = computePricing(PRICING_GOLDEN.input);
  check('minimum rate and quote', p.minHourly === PRICING_GOLDEN.expect.minHourly && p.minProjectQuote === PRICING_GOLDEN.expect.minProjectQuote);
  const flat = Array(12).fill(1000);
  const cf = runCashflow({ streams: [{ monthly: flat }], expenses: [] }, { setAsidePct: 10, startingBuffer: 0, bufferMonths: 0, reinvestPct: 50, drawMode: 'auto', stressStart: 0, stressMode: 'zero' });
  check('vault pays 300, 200, 300 and holds 400 for Jan 15', cf.buckets.tax.payments.join() === '300,200,300' && cf.buckets.tax.dueJan15 === 400);
  check('strict parser rejects 1e7, 0x10, 50abc, Infinity, empty', ['1e7', '1e-7', '0x10', '50abc', 'Infinity', ''].every((s) => !parseDecimal(s, { min: 0, max: 1e9, dp: 4 }).ok));
  check('plain decimal never uses exponents', plainDecimal(1e-7, 7) === '0.0000001' && plainDecimal(0.0001, 4) === '0.0001');
  check('hash round trip for all presets', PRESET_IDS.every((id) => {
    const s = defaultState(id);
    s.stateCode = 'OTHER';
    s.stateRatePct = 0.0001;
    return JSON.stringify(parseHash(serializeHash(s)).state) === JSON.stringify(s);
  }));
  check('CSV formula injection neutralized', ['=1', '+1', '-1', '@1', '\t=1', '\r=1', ' \u200B=1', '\uFEFF=1'].every((x) => neutralizeCell(x).startsWith("'")));
  check('JSON import blocks __proto__', !importScenario('{"__proto__":{"x":1}}').ok && ({}).x === undefined);
  check('JSON scenario round trip', importScenario(exportScenario(defaultState('creator'))).ok);
  const en = Object.keys(DICT.en);
  check('English and Spanish have the same keys', en.length === Object.keys(DICT.es).length && en.every((k) => k in DICT.es));
  return rows;
}
