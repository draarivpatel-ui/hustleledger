// Hand-worked golden vectors shared by the Node tests and the in-page self-test.
// Every expected value below was worked out by hand on paper from the 2026 rules, line by
// line, with cents rounded half up. They are never copied from engine output.

export const TAX_GOLDEN = Object.freeze([
  {
    id: 'single-10k',
    note: 'Single, $10,000 profit. NE = 10,000 x 0.9235 = 9,235.00. SS = 9,235 x 12.4% = 1,145.14. ' +
      'Medicare = 9,235 x 2.9% = 267.815 -> 267.82 (half up). SE tax = 1,412.96, half = 706.48. ' +
      'AGI = 9,293.52 < 16,100 so income tax 0. Federal total 1,412.96.',
    input: { grossReceipts: 10000, expenses: 0, filingStatus: 'single', qbi: true },
    expect: { netEarningsSE: 9235, ssTax: 1145.14, medicareTax: 267.82, seTax: 1412.96, deductibleHalfSE: 706.48, agi: 9293.52, taxableIncome: 0, incomeTax: 0, federalTotal: 1412.96 }
  },
  {
    id: 'se-threshold-below',
    note: 'Profit 433.12 -> NE = 433.12 x 0.9235 = 399.98632 -> 399.99 < 400: no SE tax.',
    input: { grossReceipts: 433.12, expenses: 0, filingStatus: 'dependent', qbi: true },
    expect: { netEarningsSE: 399.99, owesSE: false, seTax: 0, federalTotal: 0 }
  },
  {
    id: 'se-threshold-at',
    note: 'Profit 433.13 -> NE = 399.995555 -> 400.00: SE tax applies. SS = 400 x 12.4% = 49.60, ' +
      'Medicare = 400 x 2.9% = 11.60, SE tax 61.20.',
    input: { grossReceipts: 433.13, expenses: 0, filingStatus: 'dependent', qbi: true },
    expect: { netEarningsSE: 400, owesSE: true, ssTax: 49.6, medicareTax: 11.6, seTax: 61.2, federalTotal: 61.2 }
  },
  {
    id: 'profit-400-is-not-400-net-earnings',
    note: 'Profit exactly 400.00 -> NE = 369.40 < 400: no SE tax (the $400 test is on 92.35% of profit).',
    input: { grossReceipts: 400, expenses: 0, filingStatus: 'dependent', qbi: true },
    expect: { netEarningsSE: 369.4, owesSE: false, seTax: 0 }
  },
  {
    id: 'oasdi-cap',
    note: 'Single, $250,000 profit. NE = 230,875.00. SS capped: 184,500 x 12.4% = 22,878.00. ' +
      'Medicare = 230,875 x 2.9% = 6,695.375 -> 6,695.38. SE = 29,573.38, half = 14,786.69. ' +
      'Addl Medicare = (230,875 - 200,000) x 0.9% = 277.875 -> 277.88.',
    input: { grossReceipts: 250000, expenses: 0, filingStatus: 'single', qbi: false },
    expect: { netEarningsSE: 230875, ssBase: 184500, ssTax: 22878, medicareTax: 6695.38, seTax: 29573.38, deductibleHalfSE: 14786.69, addlMedicare: 277.88 }
  },
  {
    id: 'oasdi-cap-with-wages',
    note: 'Single, $250,000 profit plus $100,000 W-2 wages. SS room = 184,500 - 100,000 = 84,500 -> SS = 10,478.00.',
    input: { grossReceipts: 250000, expenses: 0, w2Wages: 100000, filingStatus: 'single', qbi: false },
    expect: { ssBase: 84500, ssTax: 10478 }
  },
  {
    id: 'dependent-vs-single',
    note: 'Dependent, $5,000 profit, $2,000 interest. NE = 4,617.50; SS = 572.57; Medicare = 133.9075 -> 133.91; ' +
      'SE = 706.48, half = 353.24. AGI = 2,000 + 5,000 - 353.24 = 6,646.76. Earned = 4,646.76. ' +
      'Std = max(1,350, 4,646.76 + 450) = 5,096.76. TI = 1,550.00, tax 10% = 155.00.',
    input: { grossReceipts: 5000, expenses: 0, unearnedIncome: 2000, filingStatus: 'dependent', qbi: false },
    expect: { seTax: 706.48, deductibleHalfSE: 353.24, agi: 6646.76, earnedIncome: 4646.76, standardDeduction: 5096.76, taxableIncome: 1550, incomeTax: 155 }
  },
  {
    id: 'single-same-income',
    note: 'Same as above but single: std 16,100 > AGI 6,646.76, so TI 0 and income tax 0.',
    input: { grossReceipts: 5000, expenses: 0, unearnedIncome: 2000, filingStatus: 'single', qbi: false },
    expect: { standardDeduction: 16100, taxableIncome: 0, incomeTax: 0 }
  },
  {
    id: 'dependent-cap',
    note: 'Dependent, $30,000 profit. NE 27,705; SS 3,435.42; Medicare 803.445 -> 803.45; SE 4,238.87; ' +
      'half 2,119.435 -> 2,119.44. AGI 27,880.56; std capped at 16,100; TI 11,780.56; tax 10% = 1,178.056 -> 1,178.06.',
    input: { grossReceipts: 30000, expenses: 0, filingStatus: 'dependent', qbi: false },
    expect: { seTax: 4238.87, deductibleHalfSE: 2119.44, standardDeduction: 16100, taxableIncome: 11780.56, incomeTax: 1178.06 }
  },
  {
    id: 'estimates-and-qbi',
    note: 'Single, $20,000 receipts, $2,000 expenses -> profit 18,000. NE 16,623.00; SS 2,061.252 -> 2,061.25; ' +
      'Medicare 482.067 -> 482.07; SE 2,543.32; half 1,271.66. AGI 16,728.34; TI before QBI 628.34. ' +
      'QBI: min(20% x 16,728.34 = 3,345.67, 20% x 628.34 = 125.668 -> 125.67) = 125.67. TI 502.67; ' +
      'tax 50.267 -> 50.27. Federal total 2,593.59 >= 1,000. 90% = 2,334.231 -> 2,334.23. ' +
      'Quarters 233,423 cents / 4 -> 583.56, 583.56, 583.56, 583.55.',
    input: { grossReceipts: 20000, expenses: 2000, filingStatus: 'single', qbi: true, priorYearTax: null },
    expect: { seTax: 2543.32, qbiDeduction: 125.67, taxableIncome: 502.67, incomeTax: 50.27, federalTotal: 2593.59, estimatesRequired: true, requiredAnnualPayment: 2334.23 }
  },
  {
    id: 'prior-year-zero-exception',
    note: 'Same business, prior-year tax $0: required annual payment = min(2,334.23, 0) = 0, so no penalty-safe installments.',
    input: { grossReceipts: 20000, expenses: 2000, filingStatus: 'single', qbi: true, priorYearTax: 0 },
    expect: { federalTotal: 2593.59, estimatesRequired: false, requiredAnnualPayment: 0 }
  },
  {
    id: 'state-flat',
    note: 'Single $10,000 profit, 5% flat state estimate on AGI 9,293.52 = 464.676 -> 464.68.',
    input: { grossReceipts: 10000, expenses: 0, filingStatus: 'single', stateRatePct: 5, qbi: true },
    expect: { stateTax: 464.68, totalTax: 1877.64 }
  }
]);

export const BRACKET_GOLDEN = Object.freeze([
  // [taxable income dollars, tax dollars], by hand from the 2026 single schedule.
  [12400, 1240], // 10% of 12,400
  [50400, 5800], // 1,240 + 38,000 x 12% = 4,560
  [105700, 17966], // 5,800 + 55,300 x 22% = 12,166
  [201775, 41024], // 17,966 + 96,075 x 24% = 23,058
  [256225, 58448], // 41,024 + 54,450 x 32% = 17,424
  [640600, 192979.25], // 58,448 + 384,375 x 35% = 134,531.25
  [700000, 214957.25] // 192,979.25 + 59,400 x 37% = 21,978
]);

export const PRICING_GOLDEN = Object.freeze({
  note: 'Goal $600 take-home, 15% set-aside, $60 overhead, 10 billable h/week, 6 weeks off. ' +
    'Billable h/month = 10 x 46 / 12 = 38.3333. Revenue needed = 600 / 0.85 + 60 = 765.8824. ' +
    'Minimum rate = 765.8824 / 38.3333 = 19.9795 -> rounded up to 19.98. ' +
    'Project of 20 h with 15% scope buffer: 19.98 x 20 x 1.15 = 459.54 -> rounded up to 460.',
  input: { takeHomeGoal: 600, taxSetAsidePct: 15, overheadMonthly: 60, billableHoursWeek: 10, weeksOff: 6, adminPct: 30, currentRate: 25, minimumWage: 7.25, projectHours: 20, scopeBufferPct: 15 },
  expect: { minHourly: 19.98, minProjectQuote: 460 }
});
