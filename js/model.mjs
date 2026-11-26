// The page's single model function: state in, every engine result out. Pure and shared by
// the page, the self-test and the browser audit, so the audit can recompute expected values.

import { computeTax } from './tax-engine.mjs';
import { runCashflow } from './cashflow-engine.mjs';
import { computePricing, analyzeProjects } from './pricing-engine.mjs';
import { scheduleOf, effectiveStateRate } from './state.mjs';

export const sumCents = (arr) => arr.reduce((a, x) => a + Math.round(x * 100), 0) / 100;

export function compute(s) {
  const schedule = scheduleOf(s);
  const gross = sumCents(s.streams.flat());
  const expenses = sumCents(s.expenses.flat());
  const tax = computeTax({
    grossReceipts: gross, expenses, w2Wages: s.w2Wages, w2Withholding: s.w2Withholding,
    unearnedIncome: s.unearnedIncome, priorYearTax: s.priorYearKnown ? s.priorYearTax : null,
    priorAgiOver150k: s.priorAgiOver150k,
    filingStatus: s.filingStatus, stateRatePct: effectiveStateRate(s), qbi: s.qbi
  });
  const autoPct = Math.ceil(tax.setAsideOfProfitPct * 100 - 1e-9) / 100;
  const setAsidePct = s.setAsideMode === 'auto' ? autoPct : s.setAsidePct;
  const cf = runCashflow(schedule, {
    setAsidePct, startingBuffer: s.startingBuffer, bufferMonths: s.bufferMonths, reinvestPct: s.reinvestPct,
    drawMode: s.drawMode, fixedDraw: s.fixedDraw, stressStart: s.stressStart, stressMode: s.stressMode
  });
  const pricing = computePricing({
    takeHomeGoal: s.takeHomeGoal, taxSetAsidePct: setAsidePct, overheadMonthly: s.overheadMonthly,
    billableHoursWeek: s.billableHoursWeek, weeksOff: s.weeksOff, adminPct: s.adminPct, currentRate: s.currentRate,
    minimumWage: s.minimumWage, projectHours: s.projectHours, scopeBufferPct: s.scopeBufferPct
  });
  const projects = analyzeProjects(s.projects, pricing.minHourly);
  return { schedule, tax, autoPct, setAsidePct, cf, pricing, projects };
}
