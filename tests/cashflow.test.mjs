import test from 'node:test';
import assert from 'node:assert/strict';
import { runCashflow, taxVaultPlan, maxSafeDraw } from '../js/cashflow-engine.mjs';
import { PRESETS } from '../js/presets.mjs';
import { computeTax } from '../js/tax-engine.mjs';

const flat = (v) => Array(12).fill(v);
const cents = (x) => Math.round(x * 100);

function presetRun(p, overrides = {}) {
  const gross = p.streams.reduce((a, s) => a + s.monthly.reduce((x, y) => x + y, 0), 0);
  const exp = p.expenses.reduce((a, s) => a + s.monthly.reduce((x, y) => x + y, 0), 0);
  const tax = computeTax({ grossReceipts: gross, expenses: exp, filingStatus: p.filingStatus, ...p.tax });
  return runCashflow(p, { setAsidePct: tax.setAsideOfProfitPct, drawMode: 'auto', ...p.plan, ...overrides });
}

test('hand vector: steady $1,000 months, 10% set-aside, vault pays Apr/Jun/Sep and leaves Q4 for Jan 15', () => {
  const r = runCashflow({ streams: [{ monthly: flat(1000) }], expenses: [] }, { setAsidePct: 10, startingBuffer: 0, bufferMonths: 0, reinvestPct: 50, drawMode: 'auto', stressStart: 0, stressMode: 'zero' });
  assert.equal(r.draw, 900); // 900 after tax every month
  assert.deepEqual(r.buckets.tax.payments, [300, 200, 300]); // Jan-Mar, Apr-May, Jun-Aug
  assert.equal(r.buckets.tax.dueJan15, 400); // Sep-Dec
  assert.equal(r.totals.draws, 10800);
  assert.equal(r.shortfallMonths, 0);
});

test('a known lean season is protected: one $3,000 month funds a $250 draw all year', () => {
  const r = runCashflow({ streams: [{ monthly: [3000, ...Array(11).fill(0)] }], expenses: [] }, { setAsidePct: 0, startingBuffer: 0, bufferMonths: 1, reinvestPct: 100, drawMode: 'auto', stressStart: 0, stressMode: 'zero' });
  assert.equal(r.draw, 250);
  assert.equal(r.targets[0], 2750, 'month 1 target covers the 11 lean months ahead');
  assert.equal(r.totals.reinvest, 0, 'nothing is skimmed that a lean month will need');
  assert.equal(r.shortfallMonths, 0);
});

test('hand vector: the buffer keeps a floor of one month of average costs', () => {
  // After tax 900 a month, floor 100: draw <= (900 - 100) / 1 in January -> $800.
  const r = runCashflow({ streams: [{ monthly: flat(1000) }], expenses: [{ monthly: flat(100) }] }, { setAsidePct: 0, startingBuffer: 0, bufferMonths: 0, reinvestPct: 0, drawMode: 'auto', stressStart: 0, stressMode: 'zero' });
  assert.equal(r.floor, 100);
  assert.equal(r.draw, 800);
  assert.ok(r.months.every((x) => x.buffer === 100), 'buffer sits on the floor all year');
  assert.equal(r.totals.bonus, 1100, 'the 100 a month above the floor from February on is overflow');
});

test('hand vector: 60-day zero-revenue pause runway, shortfall and safe draw', () => {
  const r = runCashflow({ streams: [{ monthly: flat(1000) }], expenses: [] }, { setAsidePct: 0, startingBuffer: 600, bufferMonths: 6, reinvestPct: 0, drawMode: 'auto', stressStart: 4, stressMode: 'zero' });
  assert.equal(r.draw, 1050); // (600 + 12,000) / 12
  assert.equal(r.stress.bufferAtPause, 400); // 600 - 4 x 50
  assert.equal(r.stress.avgBurn, 1050);
  assert.equal(r.stress.runwayMonths, 0.3); // 400 / 1,050 = 0.38, floored to a tenth
  assert.equal(r.stress.shortfall, 2000); // 650 in May + 1,050 in June + 6 later months x 50 (1,000 in, 1,050 out)
  assert.equal(r.stress.safeDraw, 766); // (600 + 4,000) / 6 = 766.67 -> $766
  assert.equal(r.stress.drawCut, 284);
  assert.equal(r.stress.status, 'act');
  assert.equal(r.stress.removed, 2000);
});

test('top-client pause removes only the largest stream for two months', () => {
  const sched = { streams: [{ monthly: flat(200) }, { monthly: flat(500) }], expenses: [{ monthly: flat(50) }] };
  const r = runCashflow(sched, { setAsidePct: 0, startingBuffer: 0, bufferMonths: 1, reinvestPct: 0, drawMode: 'auto', stressStart: 2, stressMode: 'top' });
  assert.equal(r.stress.topIndex, 1);
  assert.equal(r.stress.removed, 1000);
});

test('stress start is clamped so the 60-day pause stays inside the plan', () => {
  const r = runCashflow({ streams: [{ monthly: flat(100) }], expenses: [] }, { setAsidePct: 0, startingBuffer: 0, bufferMonths: 1, reinvestPct: 0, drawMode: 'auto', stressStart: 11, stressMode: 'zero' });
  assert.equal(r.stress.start, 10);
});

test('vault releases money on a loss month but never more than it holds', () => {
  const rows = taxVaultPlan([cents(1000), cents(-600), cents(0), cents(-1000), ...Array(8).fill(0)], 20);
  assert.equal(rows[0].taxSet, 20000);
  assert.equal(rows[1].taxSet, -12000); // YTD 400 -> target 80
  assert.equal(rows[3].taxPaid, 8000); // April pays the 80 held
  assert.equal(rows[3].taxSet, 0, 'nothing left to release after paying');
});

for (const p of PRESETS) {
  test(`preset ${p.id}: every profit dollar is allocated exactly once`, () => {
    const r = presetRun(p);
    const a = r.allocation;
    assert.equal(cents(a.tax) + cents(a.buffer) + cents(a.owner) + cents(a.reinvest), cents(r.totals.profit));
    assert.equal(cents(r.buckets.tax.paid) + cents(r.buckets.tax.dueJan15), cents(r.buckets.tax.setAside));
  });
  test(`preset ${p.id}: the auto draw never runs short, keeps the floor, and is the largest such whole dollar`, () => {
    const r = presetRun(p);
    assert.equal(r.shortfallMonths, 0);
    assert.equal(r.belowFloorMonths, 0);
    assert.ok(r.draw > 0 && r.floor > 0);
    const plusOne = presetRun(p, { drawMode: 'fixed', fixedDraw: r.draw + 1 });
    assert.ok(plusOne.belowFloorMonths > 0 || plusOne.shortfallMonths > 0, `${p.id}: $1 more must break the floor`);
  });
}

test('maxSafeDraw never goes negative when the plan starts with losses', () => {
  assert.equal(maxSafeDraw([-50000, ...Array(11).fill(1000)], 0), 0);
});


test('60-day pause flags a negative cumulative month as cash-out even when later receipts recover', () => {
  const monthly = [0, 0, 3000, ...Array(9).fill(0)];
  const expenses = [1000, ...Array(11).fill(0)];
  const r = runCashflow(
    { streams: [{ monthly }], expenses: [{ monthly: expenses }] },
    { setAsidePct: 0, startingBuffer: 100, bufferMonths: 0, reinvestPct: 0, drawMode: 'fixed', fixedDraw: 0, stressStart: 0, stressMode: 'zero' }
  );
  assert.equal(r.stress.buffers[0], -900);
  assert.equal(r.stress.cashOut, true);
  assert.equal(r.stress.cashOutMonth, 0);
  assert.deepEqual(r.stress.cashOutMonths, [0, 1]);
  assert.equal(r.stress.status, 'act');
  assert.notEqual(r.stress.status, 'watch');
});
