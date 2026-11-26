// Irregular cash-flow smoother with a 3-bucket split and a 60-day client-pause stress test.
// Pure and deterministic: no clock, no randomness, integer cents throughout.
//
// Buckets
//   1. Tax Reserve Vault: each month moves (set-aside % x year-to-date profit) minus what is
//      already set aside, so a loss month releases money back. The vault pays what it holds at
//      the start of April, June and September (the Apr 15, Jun 15 and Sep 15 due dates); what is
//      left in December is the Jan 15, 2027 payment. Paying each period's own accrual is the idea
//      behind the annualized income installment method (Form 2210 Schedule AI) for seasonal income.
//   2. Lean-Month Runway Buffer: business cash after tax. It pays the steady owner draw and never
//      plans to fall below a floor of one month of average costs. Its target is the larger of
//      (buffer months x monthly need) and the floor plus the deficit still ahead in the plan, so a
//      busy month never skims away money a known lean month will need.
//   3. Operating Reinvestment and Steady Owner Draw: the steady draw paid every month, plus any
//      buffer overflow, split between reinvestment and an owner bonus.

import { toCents, toDollars, mulDivHalfUp, pctToPpm, sum } from './money.mjs';

export const MONTHS = 12;
export const PAYMENT_MONTHS = Object.freeze([3, 5, 8]); // April, June, September

/** Income and expense totals per month, in cents. */
export function monthTotals(schedule) {
  const income = Array(MONTHS).fill(0);
  const expense = Array(MONTHS).fill(0);
  for (const s of schedule.streams) for (let m = 0; m < MONTHS; m += 1) income[m] += toCents(s.monthly[m] || 0);
  for (const e of schedule.expenses) for (let m = 0; m < MONTHS; m += 1) expense[m] += toCents(e.monthly[m] || 0);
  return { income, expense };
}

/** Tax vault plan for a profit series (cents) at a set-aside rate. Independent of the owner draw. */
export function taxVaultPlan(profit, setAsidePct) {
  const ppm = pctToPpm(Math.max(0, setAsidePct));
  let cum = 0;
  let setSoFar = 0;
  let vault = 0;
  const rows = [];
  for (let m = 0; m < MONTHS; m += 1) {
    let paid = 0;
    if (PAYMENT_MONTHS.includes(m)) {
      paid = vault;
      vault = 0;
    }
    cum += profit[m];
    const target = mulDivHalfUp(Math.max(0, cum), ppm, 1000000);
    // A loss can only release what is still in the vault, never money already sent to the IRS.
    const set = Math.max(target - setSoFar, -vault) + 0; // + 0 turns -0 into 0
    setSoFar += set;
    vault += set;
    rows.push({ taxSet: set, taxPaid: paid, vault, afterTax: profit[m] - set });
  }
  return rows;
}

/**
 * Largest whole-dollar steady draw (cents) that keeps every month-end buffer at or above the
 * floor (one month of average costs), so owner pay never runs short and the business can still
 * pay its own bills for a month: start + after-tax profit through month m - (m + 1) x draw >= floor.
 */
export function maxSafeDraw(afterTax, startingBufferCents, floorCents = 0) {
  let best = Infinity;
  let cum = startingBufferCents - floorCents;
  for (let m = 0; m < MONTHS; m += 1) {
    cum += afterTax[m];
    best = Math.min(best, cum / (m + 1));
  }
  if (!Number.isFinite(best) || best <= 0) return 0;
  return Math.floor(best / 100) * 100;
}

/** Buffer target per month: max(bufferMonths x need, floor + deficit still ahead in the plan). */
export function bufferTargets(afterTax, drawCents, needCents, bufferMonths, floorCents = 0) {
  const base = mulDivHalfUp(needCents, Math.round(bufferMonths * 10), 10);
  const out = [];
  for (let m = 0; m < MONTHS; m += 1) {
    let run = 0;
    let worst = 0;
    for (let k = m + 1; k < MONTHS; k += 1) {
      run += drawCents - afterTax[k];
      worst = Math.max(worst, run);
    }
    out.push(Math.max(base, worst + floorCents));
  }
  return { base, targets: out };
}

function simulate(income, expense, vaultRows, drawCents, targets, startCents, reinvestPct) {
  const reinvestPpm = pctToPpm(reinvestPct);
  let buffer = startCents;
  const months = [];
  for (let m = 0; m < MONTHS; m += 1) {
    const v = vaultRows[m];
    buffer += v.afterTax;
    const paid = Math.min(drawCents, Math.max(0, buffer));
    const shortfall = drawCents - paid;
    buffer -= paid;
    let reinvest = 0;
    let bonus = 0;
    if (buffer > targets[m]) {
      const overflow = buffer - targets[m];
      reinvest = mulDivHalfUp(overflow, reinvestPpm, 1000000);
      bonus = overflow - reinvest;
      buffer = targets[m];
    }
    months.push({
      income: income[m], expense: expense[m], profit: income[m] - expense[m],
      taxSet: v.taxSet, taxPaid: v.taxPaid, vault: v.vault, afterTax: v.afterTax,
      draw: paid, shortfall, reinvest, bonus, buffer
    });
  }
  return months;
}

function stressIncome(schedule, mode, start) {
  const s = Math.min(MONTHS - 2, Math.max(0, start));
  const annual = schedule.streams.map((st) => sum(st.monthly.map((x) => toCents(x || 0))));
  let top = 0;
  for (let i = 1; i < annual.length; i += 1) if (annual[i] > annual[top]) top = i;
  const income = Array(MONTHS).fill(0);
  let removed = 0;
  schedule.streams.forEach((st, i) => {
    for (let m = 0; m < MONTHS; m += 1) {
      const c = toCents(st.monthly[m] || 0);
      const paused = (m === s || m === s + 1) && (mode === 'zero' || i === top);
      if (paused) removed += c;
      else income[m] += c;
    }
  });
  return { income, removed, topIndex: top, start: s };
}

/**
 * Run the plan. Dollar inputs:
 *   schedule: { streams: [{ monthly[12] }], expenses: [{ monthly[12] }] }
 *   settings: { setAsidePct, startingBuffer, bufferMonths, reinvestPct, drawMode 'auto'|'fixed',
 *               fixedDraw, stressStart 0..10, stressMode 'top'|'zero' }
 */
export function runCashflow(schedule, settings) {
  const { income, expense } = monthTotals(schedule);
  const profit = income.map((x, m) => x - expense[m]);
  const startCents = toCents(settings.startingBuffer || 0);
  const vaultRows = taxVaultPlan(profit, settings.setAsidePct || 0);
  const afterTax = vaultRows.map((r) => r.afterTax);
  const avgExpense = Math.round(sum(expense) / MONTHS);
  const floor = avgExpense;
  const autoDraw = maxSafeDraw(afterTax, startCents, floor);
  const draw = settings.drawMode === 'fixed' ? toCents(settings.fixedDraw || 0) : autoDraw;
  const need = draw + avgExpense;
  const { base: baseTarget, targets } = bufferTargets(afterTax, draw, need, settings.bufferMonths || 0, floor);
  const months = simulate(income, expense, vaultRows, draw, targets, startCents, settings.reinvestPct || 0);

  const totals = {
    income: sum(income), expense: sum(expense), profit: sum(profit),
    taxSet: sum(months.map((x) => x.taxSet)), taxPaid: sum(months.map((x) => x.taxPaid)),
    draws: sum(months.map((x) => x.draw)), shortfall: sum(months.map((x) => x.shortfall)),
    reinvest: sum(months.map((x) => x.reinvest)), bonus: sum(months.map((x) => x.bonus))
  };
  const endBuffer = months[MONTHS - 1].buffer;
  const endVault = months[MONTHS - 1].vault;
  let lowest = startCents;
  let lowestMonth = -1;
  months.forEach((x, m) => { if (x.buffer < lowest) { lowest = x.buffer; lowestMonth = m; } });

  // ---- 60-day client-pause stress test ----
  const st = stressIncome(schedule, settings.stressMode === 'zero' ? 'zero' : 'top', settings.stressStart ?? 0);
  const sProfit = st.income.map((x, m) => x - expense[m]);
  const sVault = taxVaultPlan(sProfit, settings.setAsidePct || 0);
  const sMonths = simulate(st.income, expense, sVault, draw, targets, startCents, settings.reinvestPct || 0);
  const bufferAtPause = st.start === 0 ? startCents : months[st.start - 1].buffer;
  const burns = [st.start, st.start + 1].map((m) => draw - sVault[m].afterTax);
  const avgBurn = (burns[0] + burns[1]) / 2;
  const runwayMonths = avgBurn > 0 ? Math.floor((Math.max(0, bufferAtPause) / avgBurn) * 10) / 10 : Infinity;
  const threshold = need;
  let actionMonth = -1;
  for (let m = st.start; m < MONTHS; m += 1) if (sMonths[m].buffer < threshold) { actionMonth = m; break; }
  const stressShortfall = sum(sMonths.map((x) => x.shortfall));
  const stressSafeDraw = maxSafeDraw(sVault.map((r) => r.afterTax), startCents, floor);
  // A negative cumulative buffer is a cash-out even if a later month brings the year back above
  // zero: later receipts cannot pay bills that were already due. Owner pay can be zero, so this
  // check is independent of the owner-pay shortfall total.
  const cashOutMonths = sMonths.flatMap((x, m) => (x.buffer < 0 ? [m] : []));
  const cashOut = cashOutMonths.length > 0;
  const cashOutMonth = cashOut ? cashOutMonths[0] : -1;
  // Act: any cash-out, owner pay runs short or under 2 months of runway. Watch: under 3 months,
  // or the buffer crosses the action threshold at any point after the pause starts. Steady otherwise.
  const status = cashOut || stressShortfall > 0 || runwayMonths < 2 ? 'act' : runwayMonths < 3 || actionMonth >= 0 ? 'watch' : 'steady';
  let sLowest = startCents;
  sMonths.forEach((x) => { if (x.buffer < sLowest) sLowest = x.buffer; });

  const d = toDollars;
  const posProfit = Math.max(1, totals.profit);
  return {
    months: months.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, d(v)]))),
    draw: d(draw), autoDraw: d(autoDraw), drawMode: settings.drawMode === 'fixed' ? 'fixed' : 'auto',
    need: d(need), avgExpense: d(avgExpense), floor: d(floor), baseTarget: d(baseTarget),
    targets: targets.map(d),
    totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, d(v)])),
    buckets: {
      tax: { setAside: d(totals.taxSet), paid: d(totals.taxPaid), dueJan15: d(endVault), payments: PAYMENT_MONTHS.map((m) => d(months[m].taxPaid)) },
      buffer: { start: d(startCents), end: d(endBuffer), change: d(endBuffer - startCents), target: d(baseTarget), lowest: d(lowest), lowestMonth },
      operating: { draws: d(totals.draws), reinvest: d(totals.reinvest), bonus: d(totals.bonus) }
    },
    // Where every dollar of profit went. These four parts always add up to the year's profit.
    allocation: {
      tax: d(totals.taxSet), buffer: d(endBuffer - startCents), owner: d(totals.draws + totals.bonus), reinvest: d(totals.reinvest),
      shares: {
        tax: totals.taxSet / posProfit, buffer: (endBuffer - startCents) / posProfit,
        owner: (totals.draws + totals.bonus) / posProfit, reinvest: totals.reinvest / posProfit
      }
    },
    shortfallMonths: months.filter((x) => x.shortfall > 0).length,
    belowFloorMonths: months.filter((x) => x.buffer < floor).length,
    deficitMonths: months.filter((x) => x.buffer < 0).length,
    stress: {
      mode: settings.stressMode === 'zero' ? 'zero' : 'top', start: st.start, topIndex: st.topIndex,
      removed: d(st.removed), bufferAtPause: d(bufferAtPause), avgBurn: d(Math.round(avgBurn)),
      runwayMonths, threshold: d(threshold), actionMonth, shortfall: d(stressShortfall),
      cashOut, cashOutMonth, cashOutMonths,
      safeDraw: d(stressSafeDraw), drawCut: d(Math.max(0, draw - stressSafeDraw)), status,
      lowest: d(sLowest), buffers: sMonths.map((x) => d(x.buffer)), shortfalls: sMonths.map((x) => d(x.shortfall))
    }
  };
}
