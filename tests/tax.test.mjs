import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTax, incomeTaxFromSchedule, selfEmploymentTax, standardDeduction, RULES_2026, TAX_YEAR } from '../js/tax-engine.mjs';
import { mulDivHalfUp, splitEven, toCents } from '../js/money.mjs';
import { TAX_GOLDEN, BRACKET_GOLDEN } from '../js/golden.mjs';

for (const g of TAX_GOLDEN) {
  test(`golden tax vector: ${g.id}`, () => {
    const r = computeTax(g.input);
    for (const [k, v] of Object.entries(g.expect)) assert.equal(r[k], v, `${g.id}.${k}`);
  });
}

test('2026 single rate schedule matches hand-worked bracket edges', () => {
  for (const [ti, tax] of BRACKET_GOLDEN) assert.equal(incomeTaxFromSchedule(toCents(ti)), toCents(tax), `TI ${ti}`);
});

test('the tax year and constants are exactly the cited 2026 values', () => {
  assert.equal(TAX_YEAR, 2026);
  assert.equal(RULES_2026.oasdiWageBaseCents, 18450000);
  assert.equal(RULES_2026.standardDeductionSingleCents, 1610000);
  assert.equal(RULES_2026.dependentMinimumCents, 135000);
  assert.equal(RULES_2026.dependentEarnedAddCents, 45000);
  assert.equal(RULES_2026.seThresholdCents, 40000);
  assert.deepEqual(RULES_2026.quarters.map((q) => q.due), ['2026-04-15', '2026-06-15', '2026-09-15', '2027-01-15']);
});

test('quarterly due dates fall on weekdays so no weekend shift applies', () => {
  for (const q of RULES_2026.quarters) {
    const day = new Date(`${q.due}T12:00:00Z`).getUTCDay();
    assert.ok(day >= 1 && day <= 5, `${q.due} is a weekday`);
  }
});

test('$399 versus $400 of net earnings decides SE tax', () => {
  assert.equal(selfEmploymentTax(toCents(399 / 0.9235 - 0.005)).owes, false);
  // Net earnings of exactly 39,900 cents and 40,000 cents via profit that maps exactly.
  const below = selfEmploymentTax(43205); // 43,205 x 0.9235 = 39,899.8 -> 39,900 cents ($399)
  const at = selfEmploymentTax(43314); // 43,314 x 0.9235 = 40,000.48 -> 40,000 cents ($400)
  assert.equal(below.netEarnings, 39900);
  assert.equal(below.seTax, 0);
  assert.equal(at.netEarnings, 40000);
  assert.ok(at.seTax > 0);
});

test('OASDI cap boundary: Social Security stops growing at the $184,500 wage base', () => {
  // 199,783.43 x 0.9235 = 184,499.997... -> 184,500.00 exactly at the cap.
  const atCap = selfEmploymentTax(toCents(199783.43));
  const above = selfEmploymentTax(toCents(205000));
  assert.equal(atCap.ssBase, 18450000);
  assert.equal(atCap.ssTax, 2287800);
  assert.equal(above.ssTax, 2287800);
  assert.ok(above.medicareTax > atCap.medicareTax, 'Medicare keeps growing past the cap');
});

test('half-cent rounding is half up: 9,235 x 15.3% lands on 1,412.955', () => {
  assert.equal(mulDivHalfUp(923500 * 153, 1, 1000), 141296);
  assert.equal(mulDivHalfUp(-5, 1, 2), -3, 'negative halves round away from zero');
  assert.equal(mulDivHalfUp(5, 1, 2), 3);
});

test('dependent standard deduction formula and cap', () => {
  assert.equal(standardDeduction('dependent', 0), 135000);
  assert.equal(standardDeduction('dependent', 50000), 135000); // 500 + 450 = 950 < 1,350
  assert.equal(standardDeduction('dependent', 100000), 145000); // 1,000 + 450
  assert.equal(standardDeduction('dependent', 1600000), 1610000); // capped at 16,100
  assert.equal(standardDeduction('single', 0), 1610000);
});

test('a business loss produces no SE tax and still offsets wages in AGI', () => {
  const r = computeTax({ grossReceipts: 1000, expenses: 3000, w2Wages: 5000, filingStatus: 'single' });
  assert.equal(r.netProfit, -2000);
  assert.equal(r.seTax, 0);
  assert.equal(r.agi, 3000);
  assert.equal(r.businessTax, 0);
});

test('state income tax: TX, FL and WA style 0% and flat-rate estimate', () => {
  const zero = computeTax({ grossReceipts: 10000, filingStatus: 'single', stateRatePct: 0 });
  assert.equal(zero.stateTax, 0);
  const high = computeTax({ grossReceipts: 10000, filingStatus: 'single', stateRatePct: 13.3 });
  assert.equal(high.stateTax, 1236.04); // 9,293.52 x 13.3% = 1,236.03816 -> 1,236.04
  const clamp = computeTax({ grossReceipts: 10000, filingStatus: 'single', stateRatePct: 99 });
  assert.equal(clamp.stateRatePct, 13.3);
});

test('quarterly threshold: under $1,000 owed means no required installments', () => {
  const r = computeTax({ grossReceipts: 6000, filingStatus: 'dependent', priorYearTax: null });
  assert.ok(r.balanceDue < 1000);
  assert.equal(r.estimatesRequired, false);
  assert.ok(r.quarters.every((q) => q.penaltySafe === 0));
  assert.ok(r.quarters.reduce((a, q) => a + q.reserve, 0) > 0, 'a reserve is still recommended');
});

test('withholding at or above the safe harbor removes the estimate requirement', () => {
  const r = computeTax({ grossReceipts: 20000, expenses: 2000, w2Wages: 4000, w2Withholding: 3000, filingStatus: 'single', priorYearTax: null });
  assert.equal(r.estimatesRequired, false);
});

test('installments split the required payment exactly to the cent', () => {
  const g = TAX_GOLDEN.find((x) => x.id === 'estimates-and-qbi');
  const r = computeTax(g.input);
  assert.deepEqual(r.quarters.map((q) => q.penaltySafe), [583.56, 583.56, 583.56, 583.55]);
  assert.equal(Math.round(r.quarters.reduce((a, q) => a + q.penaltySafe, 0) * 100), 233423);
  assert.deepEqual(splitEven(-7, 4), [-2, -2, -2, -1]);
});

test('per-payout set-aside is business tax over gross, rounded up to a half percent', () => {
  const r = computeTax({ grossReceipts: 10000, filingStatus: 'single' });
  assert.equal(r.businessTax, 1412.96);
  assert.ok(Math.abs(r.perPayoutPct - 14.1296) < 1e-9);
  assert.equal(r.perPayoutRecommendedPct, 14.5);
});

test('business tax isolates the tax the side hustle adds on top of a W-2 job', () => {
  const withJob = computeTax({ grossReceipts: 8000, w2Wages: 12000, filingStatus: 'single', qbi: false });
  const jobOnly = computeTax({ grossReceipts: 0, w2Wages: 12000, filingStatus: 'single', qbi: false });
  assert.equal(withJob.businessTax, Math.round((withJob.federalTotal - jobOnly.federalTotal) * 100) / 100);
  assert.ok(withJob.setAsideOfProfitPct > 14, 'income tax now applies on top of SE tax');
});


test('Additional Medicare Tax applies to W-2 Medicare wages even with no SE income', () => {
  const r = computeTax({ grossReceipts: 0, w2Wages: 250000, filingStatus: 'single', qbi: false });
  assert.equal(r.netEarningsSE, 0);
  assert.equal(r.seTax, 0);
  assert.equal(r.addlMedicare, 450);
  assert.equal(r.federalTotal, r.incomeTax + 450);
  const at199999 = computeTax({ grossReceipts: 0, w2Wages: 199999.99, filingStatus: 'single', qbi: false });
  assert.equal(at199999.addlMedicare, 0);
});

test('Additional Medicare ignores SE earnings below the 400 dollar Schedule SE cutoff', () => {
  const below = computeTax({ grossReceipts: 400, w2Wages: 200000, filingStatus: 'single', qbi: false });
  assert.equal(below.netEarningsSE, 369.4);
  assert.equal(below.owesSE, false);
  assert.equal(below.seTax, 0);
  assert.equal(below.addlMedicare, 0);
  const above = computeTax({ grossReceipts: 500, w2Wages: 200000, filingStatus: 'single', qbi: false });
  assert.equal(above.netEarningsSE, 461.75);
  assert.equal(above.owesSE, true);
  assert.equal(above.addlMedicare, 4.16);
});

test('solo proprietor QBI phases out to zero by the top of the 2026 single range', () => {
  const r = computeTax({ grossReceipts: 400000, expenses: 0, filingStatus: 'single', qbi: true });
  assert.ok(r.taxableBeforeQbi >= 276750, `taxable income before QBI ${r.taxableBeforeQbi}`);
  assert.equal(r.qbiDeduction, 0);
  assert.equal(r.taxableIncome, r.taxableBeforeQbi);
  const low = computeTax({ grossReceipts: 20000, expenses: 2000, filingStatus: 'single', qbi: true });
  assert.ok(low.qbiDeduction > 0);
});

test('the prior-year safe harbor uses 110 percent only when prior AGI was over 150000', () => {
  const base = { grossReceipts: 50000, expenses: 0, filingStatus: 'single', qbi: false, priorYearTax: 5000 };
  const regular = computeTax({ ...base, priorAgiOver150k: false });
  const high = computeTax({ ...base, priorAgiOver150k: true });
  assert.equal(regular.priorYearSafeHarborPct, 100);
  assert.equal(regular.requiredAnnualPayment, 5000);
  assert.equal(high.priorYearSafeHarborPct, 110);
  assert.equal(high.requiredAnnualPayment, 5500);
  assert.ok(high.requiredAnnualPayment > regular.requiredAnnualPayment);
});

test('Form 1040-ES balance is federal net of withholding while reserve adds state separately', () => {
  const r = computeTax({ grossReceipts: 30000, expenses: 2000, w2Wages: 10000, w2Withholding: 5000, filingStatus: 'single', stateRatePct: 5, qbi: false, priorYearTax: null });
  assert.equal(r.balanceDue, Math.round((r.federalTotal - r.withholding) * 100) / 100);
  const reserveSum = Math.round(r.quarters.reduce((a, q) => a + q.reserve, 0) * 100) / 100;
  const expectedReserve = Math.round((Math.max(0, r.balanceDue) + r.businessState) * 100) / 100;
  assert.equal(reserveSum, expectedReserve);
  assert.notEqual(reserveSum, Math.max(0, r.balanceDue), 'reserve is more than the IRS federal balance when state tax applies');
});


test('solo proprietor QBI is reduced linearly at the midpoint of the phase-in range', () => {
  // Profit 1,000 gives NE 923.50. With W-2 wages already above the OASDI cap, SE tax is only
  // Medicare 923.50 x 2.9% = 26.78 and half is 13.39. Wages 254,363.39 make taxable income
  // before QBI exactly 239,250, the midpoint of 201,750 to 276,750. QBI base is 986.61,
  // 20% is 197.32, and half is reduced away, leaving 98.66.
  const r = computeTax({ grossReceipts: 1000, expenses: 0, w2Wages: 254363.39, filingStatus: 'single', qbi: true });
  assert.equal(r.netEarningsSE, 923.5);
  assert.equal(r.seTax, 26.78);
  assert.equal(r.deductibleHalfSE, 13.39);
  assert.equal(r.taxableBeforeQbi, 239250);
  assert.equal(r.qbiDeduction, 98.66);
});
