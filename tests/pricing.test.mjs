import test from 'node:test';
import assert from 'node:assert/strict';
import { computePricing, analyzeProjects } from '../js/pricing-engine.mjs';
import { PRICING_GOLDEN } from '../js/golden.mjs';

test('golden: minimum hourly rate and flat project quote', () => {
  const r = computePricing(PRICING_GOLDEN.input);
  assert.equal(r.minHourly, PRICING_GOLDEN.expect.minHourly);
  assert.equal(r.minProjectQuote, PRICING_GOLDEN.expect.minProjectQuote);
  assert.equal(r.billableHoursMonth, 38.33);
});

test('admin share changes the real hourly value, not the minimum rate', () => {
  const a = computePricing({ ...PRICING_GOLDEN.input, adminPct: 0 });
  const b = computePricing({ ...PRICING_GOLDEN.input, adminPct: 50 });
  assert.equal(a.minHourly, b.minHourly);
  assert.ok(b.effectiveHourly < a.effectiveHourly);
  // $25/h x 38.333 h = 958.33; minus 60 = 898.33; x 0.85 = 763.58; / 76.667 h = 9.96
  assert.equal(b.effectiveHourly, 9.96);
});

test('warns when the real hourly value falls below the minimum wage benchmark', () => {
  const r = computePricing({ ...PRICING_GOLDEN.input, currentRate: 10, adminPct: 40 });
  assert.equal(r.belowMinimumWage, true);
  assert.equal(r.belowMinimumRate, true);
  const ok = computePricing({ ...PRICING_GOLDEN.input, currentRate: 40, adminPct: 10 });
  assert.equal(ok.belowMinimumWage, false);
});

test('zero billable hours is reported as invalid, never as Infinity', () => {
  const r = computePricing({ ...PRICING_GOLDEN.input, billableHoursWeek: 0 });
  assert.equal(r.valid, false);
  assert.equal(r.minHourly, null);
  assert.equal(r.minProjectQuote, null);
});

test('scope creep: quoted versus logged hours gives real rate and creep cost', () => {
  const r = analyzeProjects([
    { name: 'A', fee: 450, estHours: 15, actualHours: 22 },
    { name: 'B', fee: 600, estHours: 20, actualHours: 19 },
    { name: 'C', fee: 100, estHours: 5, actualHours: 0 }
  ], 25);
  const [a, b, c] = r.rows;
  assert.equal(a.quotedRate, 30);
  assert.equal(a.effectiveRate, 20.45); // 450 / 22
  assert.equal(a.creepHours, 7);
  assert.equal(a.creepPct, 46.7);
  assert.equal(a.creepCost, 210); // 7 h x $30
  assert.equal(a.belowMinimum, true);
  assert.equal(b.creepCost, 0, 'finishing early is not negative creep cost');
  assert.equal(b.belowMinimum, false);
  assert.equal(c.effectiveRate, null, 'no hours logged yet');
  assert.equal(r.totals.belowMinimumCount, 1);
  assert.equal(r.totals.effectiveRate, 28.05); // 1,150 / 41
});


test('a loss is a loss in full and never becomes a negative tax refund', () => {
  const r = computePricing({ ...PRICING_GOLDEN.input, currentRate: 0, overheadMonthly: 100, taxSetAsidePct: 60 });
  assert.equal(r.currentTakeHome, -100);
  assert.equal(r.effectiveHourly < 0, true);
});

test('a 100 percent tax set-aside is infeasible instead of silently clamped', () => {
  const r = computePricing({ ...PRICING_GOLDEN.input, taxSetAsidePct: 100 });
  assert.equal(r.reserveInfeasible, true);
  assert.equal(r.valid, false);
  assert.equal(r.minHourly, null);
  assert.equal(r.minProjectQuote, null);
  const over = computePricing({ ...PRICING_GOLDEN.input, taxSetAsidePct: 120 });
  assert.equal(over.reserveInfeasible, true);
  assert.equal(over.valid, false);
});

test('a 100 percent reserve rate makes the 600 dollar monthly revenue target infeasible', () => {
  const r = computePricing({ ...PRICING_GOLDEN.input, takeHomeGoal: 600, taxSetAsidePct: 100 });
  assert.equal(r.revenueNeeded, null);
  assert.equal(r.minHourly, null);
  assert.equal(r.minProjectQuote, null);
  assert.notEqual(r.revenueNeeded, 0);
});
