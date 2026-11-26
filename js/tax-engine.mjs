// HustleLedger federal tax engine, tax year 2026 only.
// Educational planning estimator for 2026 federal rules, not licensed tax or legal advice.
//
// Sources for every constant (see README "Sources"):
//   Rev. Proc. 2025-32 / IRS IR-2025-103: 2026 brackets, $16,100 single standard deduction,
//     dependent standard deduction = greater of $1,350 or earned income + $450, capped at $16,100.
//   SSA 2026 fact sheet / Federal Register 2025-19763: OASDI contribution and benefit base $184,500.
//   Schedule SE (Form 1040): line 4a = net profit x 92.35%; line 4c below $400 means no SE tax;
//     line 10 = 12.4% up to the wage base minus W-2 Social Security wages; line 11 = 2.9%;
//     line 13 = 50% of SE tax as an adjustment to income.
//   Form 8959: 0.9% Additional Medicare Tax above $200,000 (single), not indexed.
//   Form 1040 instructions, Standard Deduction Worksheet for Dependents footnote (Pub 501): earned
//     income = Form 1040 line 1z wages plus Schedule 1 line 3 (business income) minus Schedule 1
//     line 15 (deductible part of SE tax), floored at zero; see IRC 63(c)(5).
//   Form 1040-ES: estimated payments generally needed when you expect to owe $1,000 or more
//     after withholding, and withholding is less than the smaller of 90% of this year's tax or
//     100% of last year's tax (110% if last year's AGI was over $150,000).
//   IRC 199A: 20% qualified business income deduction limited to 20% of taxable income before it.
//     This solo-proprietor model has zero W-2 employee wages and zero UBIA qualified property,
//     so the deduction phases out linearly across the 2026 single phase-in range.
//
// Every amount is integer cents; each rate line rounds half away from zero (see money.mjs).

import { toCents, toDollars, mulDivHalfUp, applyPct, splitEven } from './money.mjs';

export const TAX_YEAR = 2026;

export const RULES_2026 = Object.freeze({
  taxYear: 2026,
  seFactor: Object.freeze({ num: 9235, den: 10000 }), // 92.35%
  seThresholdCents: 40000, // $400 of net earnings (Schedule SE line 4c)
  ssRatePerMille: 124, // 12.4%
  medicareRatePerMille: 29, // 2.9%
  oasdiWageBaseCents: 18450000, // $184,500
  addlMedicareThresholdCents: 20000000, // $200,000 single
  addlMedicarePerMille: 9, // 0.9%
  standardDeductionSingleCents: 1610000, // $16,100
  dependentMinimumCents: 135000, // $1,350
  dependentEarnedAddCents: 45000, // $450
  estimatedTaxThresholdCents: 100000, // $1,000
  safeHarborCurrentPct: 90,
  safeHarborPriorPct: 100,
  safeHarborPriorHighAgiPct: 110,
  qbiPct: 20,
  qbiThresholdSingleCents: 20175000, // $201,750 for 2026 single filers
  qbiPhaseRangeSingleCents: 7500000, // $75,000 phase-in range, ending at $276,750
  // Single filer 2026 rate schedule: [upper bound of bracket in cents, rate per mille]
  brackets: Object.freeze([
    Object.freeze([1240000, 100]),
    Object.freeze([5040000, 120]),
    Object.freeze([10570000, 220]),
    Object.freeze([20177500, 240]),
    Object.freeze([25622500, 320]),
    Object.freeze([64060000, 350]),
    Object.freeze([Infinity, 370])
  ]),
  // Form 1040-ES payment periods for calendar-year 2026 and their due dates.
  quarters: Object.freeze([
    Object.freeze({ q: 1, due: '2026-04-15', firstMonth: 0, lastMonth: 2 }),
    Object.freeze({ q: 2, due: '2026-06-15', firstMonth: 3, lastMonth: 4 }),
    Object.freeze({ q: 3, due: '2026-09-15', firstMonth: 5, lastMonth: 7 }),
    Object.freeze({ q: 4, due: '2027-01-15', firstMonth: 8, lastMonth: 11 })
  ]),
  stateNoIncomeTax: Object.freeze(['TX', 'FL', 'WA']),
  stateRateMaxPct: 13.3
});

export const SOURCES = Object.freeze([
  { id: 'rp2532', label: 'Rev. Proc. 2025-32 (2026 inflation adjustments)', url: 'https://www.irs.gov/pub/irs-drop/rp-25-32.pdf' },
  { id: 'ir25103', label: 'IRS IR-2025-103: 2026 tax inflation adjustments', url: 'https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill' },
  { id: 'ssa', label: 'SSA: 2026 contribution and benefit base $184,500', url: 'https://www.ssa.gov/OACT/COLA/cbbdet.html' },
  { id: 'sse', label: 'IRS Schedule SE (Form 1040) and instructions', url: 'https://www.irs.gov/forms-pubs/about-schedule-se-form-1040' },
  { id: 'f8959', label: 'IRS Form 8959: Additional Medicare Tax', url: 'https://www.irs.gov/forms-pubs/about-form-8959' },
  { id: 'irc199a', label: '26 USC 199A: qualified business income deduction', url: 'https://uscode.house.gov/view.xhtml?req=(title:26%20section:199A%20edition:prelim)' },
  { id: 'p501', label: 'IRS Publication 501: standard deduction for dependents', url: 'https://www.irs.gov/publications/p501' },
  { id: 'i1040', label: 'Instructions for Form 1040: dependent standard deduction worksheet', url: 'https://www.irs.gov/instructions/i1040gi' },
  { id: 'es', label: 'IRS Form 1040-ES: estimated tax for individuals', url: 'https://www.irs.gov/forms-pubs/about-form-1040-es' },
  { id: 'p505', label: 'IRS Publication 505: tax withholding and estimated tax', url: 'https://www.irs.gov/publications/p505' }
]);

/** Federal income tax on taxable income (cents) from the 2026 single rate schedule. */
export function incomeTaxFromSchedule(taxableCents, rules = RULES_2026) {
  if (taxableCents <= 0) return 0;
  let tax = 0;
  let lower = 0;
  for (const [upper, perMille] of rules.brackets) {
    if (taxableCents <= lower) break;
    const slice = Math.min(taxableCents, upper) - lower;
    tax += mulDivHalfUp(slice, perMille, 1000);
    lower = upper;
  }
  return tax;
}

/** Marginal federal income tax bracket rate (percent) for taxable income in cents. */
export function marginalRatePct(taxableCents, rules = RULES_2026) {
  for (const [upper, perMille] of rules.brackets) {
    if (taxableCents < upper) return perMille / 10;
  }
  return 37;
}

/** Schedule SE for one person. Returns integer cents. */
export function selfEmploymentTax(netProfitCents, w2MedicareWagesCents = 0, rules = RULES_2026) {
  const netEarnings = netProfitCents > 0 ? mulDivHalfUp(netProfitCents, rules.seFactor.num, rules.seFactor.den) : 0;
  const owes = netEarnings >= rules.seThresholdCents;
  // Form 8959 Part II counts net SE earnings only when they reach the Schedule SE $400 cutoff.
  // W-2 Medicare wages count on their own even when the business stays below that cutoff.
  const countedSeEarnings = owes ? netEarnings : 0;
  const addlBase = Math.max(0, Math.max(0, w2MedicareWagesCents) + countedSeEarnings - rules.addlMedicareThresholdCents);
  const addlMedicare = mulDivHalfUp(addlBase, rules.addlMedicarePerMille, 1000);
  if (!owes) {
    return { netEarnings, owes: false, ssBase: 0, ssTax: 0, medicareTax: 0, seTax: 0, deductibleHalf: 0, addlMedicare };
  }
  const ssRoom = Math.max(0, rules.oasdiWageBaseCents - Math.max(0, w2MedicareWagesCents));
  const ssBase = Math.min(netEarnings, ssRoom);
  const ssTax = mulDivHalfUp(ssBase, rules.ssRatePerMille, 1000);
  const medicareTax = mulDivHalfUp(netEarnings, rules.medicareRatePerMille, 1000);
  const seTax = ssTax + medicareTax;
  const deductibleHalf = mulDivHalfUp(seTax, 1, 2);
  return { netEarnings, owes: true, ssBase, ssTax, medicareTax, seTax, deductibleHalf, addlMedicare };
}

/** 2026 standard deduction in cents. */
export function standardDeduction(filingStatus, earnedIncomeCents, rules = RULES_2026) {
  if (filingStatus === 'dependent') {
    const earned = Math.max(0, earnedIncomeCents);
    return Math.min(rules.standardDeductionSingleCents, Math.max(rules.dependentMinimumCents, earned + rules.dependentEarnedAddCents));
  }
  return rules.standardDeductionSingleCents;
}

function federalCore(c, rules) {
  const netProfit = c.gross - c.expenses;
  const se = selfEmploymentTax(netProfit, c.wages, rules);
  const agi = c.wages + c.unearned + netProfit - se.deductibleHalf;
  const earnedIncome = Math.max(0, c.wages + netProfit - se.deductibleHalf);
  const stdDeduction = standardDeduction(c.filingStatus, earnedIncome, rules);
  const tiBeforeQbi = Math.max(0, agi - stdDeduction);
  const qbiBase = Math.max(0, netProfit - se.deductibleHalf);
  let qbiDeduction = 0;
  if (c.qbi && qbiBase > 0) {
    // Solo proprietor model: the business pays no W-2 employee wages and owns no UBIA qualified
    // property, so the wage/UBIA limit is zero. Inside the phase-in range the otherwise allowable
    // 20% deduction is reduced linearly; at the top of the range it is fully phased out.
    const qbi20 = mulDivHalfUp(qbiBase, rules.qbiPct, 100);
    const excess = Math.min(rules.qbiPhaseRangeSingleCents, Math.max(0, tiBeforeQbi - rules.qbiThresholdSingleCents));
    const reduction = mulDivHalfUp(qbi20, excess, rules.qbiPhaseRangeSingleCents);
    const phasedQbi = qbi20 - reduction;
    qbiDeduction = Math.min(phasedQbi, mulDivHalfUp(tiBeforeQbi, rules.qbiPct, 100));
  }
  const taxableIncome = Math.max(0, tiBeforeQbi - qbiDeduction);
  const incomeTax = incomeTaxFromSchedule(taxableIncome, rules);
  const federalTotal = incomeTax + se.seTax + se.addlMedicare;
  const stateTax = c.stateRatePct > 0 ? Math.max(0, applyPct(Math.max(0, agi), c.stateRatePct)) : 0;
  return { netProfit, se, agi, earnedIncome, stdDeduction, tiBeforeQbi, qbiBase, qbiDeduction, taxableIncome, incomeTax, federalTotal, stateTax };
}

/**
 * Full 2026 estimate. Dollar inputs (validated elsewhere):
 *   grossReceipts, expenses, w2Wages, w2Withholding, unearnedIncome, priorYearTax,
 *   priorAgiOver150k boolean, filingStatus 'single' | 'dependent', stateRatePct (0 to 13.3), qbi boolean.
 * All outputs are dollars rounded to the cent, computed from integer cents.
 */
export function computeTax(input, rules = RULES_2026) {
  const c = {
    gross: toCents(input.grossReceipts || 0),
    expenses: toCents(input.expenses || 0),
    wages: toCents(input.w2Wages || 0),
    unearned: toCents(input.unearnedIncome || 0),
    withholding: toCents(input.w2Withholding || 0),
    filingStatus: input.filingStatus === 'dependent' ? 'dependent' : 'single',
    stateRatePct: Math.min(rules.stateRateMaxPct, Math.max(0, input.stateRatePct || 0)),
    qbi: input.qbi !== false,
    priorAgiOver150k: input.priorAgiOver150k === true
  };
  const priorYearTax = input.priorYearTax === null || input.priorYearTax === undefined ? null : toCents(input.priorYearTax);

  const full = federalCore(c, rules);
  const base = federalCore({ ...c, gross: 0, expenses: 0 }, rules);

  // Tax caused by the business: everything with it minus everything without it.
  const businessFederal = full.federalTotal - base.federalTotal;
  const businessState = full.stateTax - base.stateTax;
  const businessTax = Math.max(0, businessFederal + businessState);
  const setAsideOfProfitPct = full.netProfit > 0 ? (businessTax / full.netProfit) * 100 : 0;
  const perPayoutPct = c.gross > 0 ? (businessTax / c.gross) * 100 : 0;
  // Round the per-payment percentage UP to the next half percent so the habit over-saves.
  const perPayoutRecommendedPct = Math.ceil(perPayoutPct * 2 - 1e-9) / 2;

  // Form 1040-ES threshold and simplified safe harbor (federal only). The prior-year leg is
  // 110% when the user says 2025 AGI was over $150,000, otherwise 100%. This is still not a
  // Form 2210 or Schedule AI penalty computation.
  const balanceDue = full.federalTotal - c.withholding;
  const ninety = mulDivHalfUp(full.federalTotal, rules.safeHarborCurrentPct, 100);
  const priorYearSafeHarborPct = c.priorAgiOver150k ? rules.safeHarborPriorHighAgiPct : rules.safeHarborPriorPct;
  const priorYearRequired = priorYearTax === null ? null : mulDivHalfUp(Math.max(0, priorYearTax), priorYearSafeHarborPct, 100);
  const requiredAnnual = priorYearRequired === null ? ninety : Math.min(ninety, priorYearRequired);
  const estimatesRequired = balanceDue >= rules.estimatedTaxThresholdCents && c.withholding < requiredAnnual;
  const penaltySafeTotal = estimatesRequired ? Math.max(0, requiredAnnual - c.withholding) : 0;
  const penaltySafe = splitEven(penaltySafeTotal, 4);
  const reserveTotal = Math.max(0, balanceDue) + businessState;
  const reserve = splitEven(Math.max(0, reserveTotal), 4);
  const quarters = rules.quarters.map((q, i) => ({ q: q.q, due: q.due, penaltySafe: toDollars(penaltySafe[i]), reserve: toDollars(reserve[i]) }));

  const d = toDollars;
  return {
    taxYear: rules.taxYear,
    filingStatus: c.filingStatus,
    grossReceipts: d(c.gross),
    expenses: d(c.expenses),
    netProfit: d(full.netProfit),
    netEarningsSE: d(full.se.netEarnings),
    owesSE: full.se.owes,
    ssBase: d(full.se.ssBase),
    ssTax: d(full.se.ssTax),
    medicareTax: d(full.se.medicareTax),
    seTax: d(full.se.seTax),
    addlMedicare: d(full.se.addlMedicare),
    deductibleHalfSE: d(full.se.deductibleHalf),
    agi: d(full.agi),
    earnedIncome: d(full.earnedIncome),
    standardDeduction: d(full.stdDeduction),
    taxableBeforeQbi: d(full.tiBeforeQbi),
    qbiDeduction: d(full.qbiDeduction),
    taxableIncome: d(full.taxableIncome),
    incomeTax: d(full.incomeTax),
    marginalRatePct: marginalRatePct(full.taxableIncome, rules),
    federalTotal: d(full.federalTotal),
    stateRatePct: c.stateRatePct,
    stateTax: d(full.stateTax),
    totalTax: d(full.federalTotal + full.stateTax),
    withholding: d(c.withholding),
    balanceDue: d(balanceDue),
    businessFederal: d(businessFederal),
    businessState: d(businessState),
    businessTax: d(businessTax),
    setAsideOfProfitPct,
    perPayoutPct,
    perPayoutRecommendedPct,
    requiredAnnualPayment: d(requiredAnnual),
    estimatesRequired,
    meetsThreshold: balanceDue >= rules.estimatedTaxThresholdCents,
    priorYearTax: priorYearTax === null ? null : d(priorYearTax),
    priorAgiOver150k: c.priorAgiOver150k,
    priorYearSafeHarborPct,
    priorYearRequired: priorYearRequired === null ? null : d(priorYearRequired),
    quarters
  };
}
