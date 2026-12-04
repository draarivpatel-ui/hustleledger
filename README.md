# HustleLedger

**[Open the live demo](https://aariv.xyz/hustleledger/)** | [Source code](https://github.com/draarivpatel-ui/hustleledger)

HustleLedger is an offline, bilingual (English and Spanish) money workbench for teens who earn from freelancing, gig work, tutoring, lawn routes, creator shops and other irregular income. It turns a 12-month income plan into four decisions a young earner actually has to make. How much of every payment to set aside for taxes, how much to pay yourself each month without running dry, how long the business survives if the biggest client disappears for 60 days, and the lowest price that still meets a take-home goal.

Everything runs in one static page. There is no account, no server, no tracking, no font or script download, and no data leaves the browser. Open `index.html` through any static server and it works.

> Educational planning estimator for 2026 federal rules, not licensed tax or legal advice.

That sentence is pinned to the bottom of every screen in both languages and printed on every action sheet. It cannot be dismissed.

## What it does

| Area | What you get |
| --- | --- |
| Taxes | A line-by-line 2026 federal estimate (Schedule C profit, Schedule SE, Additional Medicare Tax, standard deduction, optional phased QBI deduction, income tax), a state estimate, the tax the side business adds on top of any W-2 job, a per-payment set-aside percentage, and the Form 1040-ES quarterly plan with the `$1,000` threshold and simplified safe-harbor check |
| Cash flow | An editable 12-month income and expense grid and a three-bucket split. Bucket 1 is the Tax Reserve Vault, bucket 2 the Lean-Month Runway Buffer, bucket 3 Reinvestment and Steady Owner Pay. Plus a month-by-month ledger and an SVG chart |
| Stress test | A 60-day client pause (lose your biggest income line, or all income, for two months) with runway months, cash-out detection in any negative cumulative month, an action threshold, unpaid owner pay, and the owner pay that would survive |
| Pricing | Minimum hourly rate and minimum flat project quote worked backward from a take-home goal, plus a warning when your real pay per hour worked falls below a minimum wage benchmark |
| Projects | Quoted fee against logged hours for each project, giving the real hourly rate, scope creep hours and percent, and the dollar value of unpaid extra work |
| Save and share | A URL hash that restores everything on reload, CSV export, and JSON scenario export and import |
| Print | A one-page tagged and accessible US Letter "Quarterly Money and Tax Action Sheet" in English or Spanish, labeled as synthetic sample data or a user-entered/imported scenario as appropriate |

Four completely synthetic sample profiles are included and each is labeled as an illustrative sample profile in the app.

1. Student Web Design Studio (a state with no income tax, dependent), with project site builds, monthly care-plan retainers, and hosting and domain costs.
2. STEM and Math Tutoring (independent high school senior, single filer), with a school-year peak, a summer dip, a summer W-2 job and a flat state estimate.
3. Lawn and Pet-Care Route (Florida, seasonal), with heavy spring and summer work, a winter trough, fuel costs and a new mower in March.
4. Creator Micro-Shop (Washington, irregular payouts), with lumpy launch months and platform fees on every sale.

## 2026 rules it uses

All constants live in `js/tax-engine.mjs` and apply to tax year 2026 only.

| Rule | 2026 value | Source |
| --- | --- | --- |
| Schedule C net profit | gross receipts minus ordinary and necessary business expenses | Schedule C |
| Net earnings from self-employment | 92.35% of net profit | Schedule SE line 4a |
| SE tax filing threshold | net earnings of `$400` or more (92.35% of profit, not profit itself) | Schedule SE line 4c |
| Social Security part of SE tax | 12.4% up to the OASDI wage base of `$184,500`, less W-2 Social Security wages | SSA 2026 contribution and benefit base |
| Medicare part of SE tax | 2.9% with no cap, plus 0.9% Additional Medicare Tax on the portion of W-2 Medicare wages plus Schedule SE-reportable net earnings above the `$200,000` single threshold; net earnings under the `$400` Schedule SE cutoff do not enter Form 8959 | Schedule SE, Form 8959 |
| SE tax adjustment | 50% of SE tax is deducted from income | Schedule SE line 13 |
| Standard deduction, single | `$16,100` | Rev. Proc. 2025-32 |
| Standard deduction, dependent | greater of `$1,350` or earned income plus `$450`, never above `$16,100` | Rev. Proc. 2025-32, Pub 501 |
| Earned income for a dependent | W-2 wages (Form 1040 line 1z) plus business income (Schedule 1 line 3) minus the deductible half of SE tax (Schedule 1 line 15), never below zero | Form 1040 instructions, dependent standard deduction worksheet, IRC 63(c)(5) |
| Federal brackets, single | 10% to `$12,400`, 12% to `$50,400`, 22% to `$105,700`, 24% to `$201,775`, 32% to `$256,225`, 35% to `$640,600`, 37% above | Rev. Proc. 2025-32 |
| QBI deduction (optional, on by default) | 20% of business income after the SE deduction, capped at 20% of taxable income before it. This solo-proprietor model has zero W-2 employee wages paid by the business and zero UBIA qualified property, so the deduction phases out linearly from `$201,750` to `$276,750` of taxable income before QBI and reaches `$0` at the top | IRC 199A |
| Estimated tax | needed when you expect to owe `$1,000` or more after withholding and withholding is under the smaller of 90% of 2026 tax or 100% of 2025 tax (110% when the user says 2025 AGI was over `$150,000`). The app presents this only as a simplified safe-harbor estimate, never as a Form 2210 or Schedule AI determination | Form 1040-ES, Pub 505 |
| 2026 due dates | Apr 15, 2026, Jun 15, 2026, Sep 15, 2026, Jan 15, 2027 (all weekdays, so no weekend shift) | Form 1040-ES |
| State income tax | 0% for a state with no income tax (including Florida and Washington), or a flat-rate estimate from 0% to 13.3% of AGI | user choice |

Every amount is held as integer cents and every rate line rounds half away from zero to the cent, the way a paper worksheet is filled in one line at a time. For example, `$9,235.00` of net earnings gives `$1,145.14` of Social Security tax and `$267.815`, which rounds to `$267.82`, of Medicare tax.

The single W-2 input is treated as Box 1 taxable wages, Box 3 Social Security wages and Box 5 Medicare wages. Users with pre-tax 401(k), HSA or section 125 amounts that make those boxes differ should adjust the entry before relying on the estimate. This simplification is disclosed beside the input and is what lets the engine use the same wages for the Social Security wage base and Form 8959.

## How the math works

**Business tax and the per-payment set-aside.** The engine computes the whole return twice, once with the business and once without it. The difference (federal plus state) is the tax the business adds. Dividing that by gross receipts and rounding up to the next half percent gives the "set aside this much of every payment" habit, so a teen with a W-2 job sees the real marginal cost of the side business, not an average.

**Tax Reserve Vault.** Each month the vault holds the set-aside rate times year-to-date profit, so a loss month releases money back (never more than the vault still holds). The vault pays what it holds at the start of April, June and September, and the December balance is the Jan 15, 2027 payment. Paying each period's own accrual is the idea behind the annualized income installment method (Form 2210 Schedule AI) that seasonal earners can use. The Taxes tab labels the reserve and vault columns as total tax savings projections for federal plus state tax, never as IRS payment amounts. The separate Form 1040-ES balance is strictly federal tax minus federal withholding. The vault payments are shown next to simplified federal installments, and the text says they are not a Form 2210 or Schedule AI determination.

**Steady owner pay and the runway buffer.** The automatic owner pay is the largest whole-dollar monthly amount for which the buffer never falls below a floor of one month of average costs.

```
draw <= (starting cash + after-tax profit through month m - floor) / (m + 1)   for every month m
```

The buffer target each month is the larger of (buffer months x monthly need) and the floor plus the deficit still ahead in the plan. Only money above that target overflows into reinvestment and an owner bonus, so a busy March never skims away the cash a known lean December will need. Every dollar of profit is accounted for exactly once (tax vault, buffer growth, owner pay, reinvestment), and the tests check this to the cent for every sample profile.

**60-day client pause.** The stress run removes either the biggest income line or all income for two months, keeps the same owner pay and the same (unforeseen) buffer targets, and reports the runway at the moment the pause hits (buffer divided by monthly burn), the action threshold (one month of need), the first month the buffer drops under it, any owner pay that cannot be covered, and the largest owner pay that would survive the pause. It also tracks cumulative cash month by month. If any month-end buffer drops below `$0`, the result is a Shortfall / Cash-Out even if a later month brings enough receipts to end the year positive, because later receipts cannot pay bills that were already due. The status is Act now on any cash-out, when pay runs short or runway is under 2 months, Watch when runway is under 3 months or the buffer crosses the threshold, and Steady otherwise.

**Minimum viable rate.** Tax falls on profit, so take-home is (revenue minus overhead) x (1 minus set-aside). A loss stays a loss in full because the tax reserve is never negative. Working backward, revenue needed is goal / (1 minus set-aside) plus overhead, and the minimum hourly rate spreads that over billable hours per month (billable hours per week x (52 minus weeks off) / 12). A set-aside of 100% or more is infeasible rather than silently clamped, so the needed revenue, minimum rate and project quote are `n/a`, never zero. Unpaid admin and marketing time does not change the minimum rate, but it does lower your real pay per hour worked, which is what the minimum wage benchmark compares. Minimum wage laws protect employees rather than the self-employed, and the app says so.

## Not modeled

- Tax credits, the kiddie tax on large investment income, and AMT.
- Real state brackets, deductions and credits. The state line is a flat rate on AGI.
- The IRS Tax Table, which can differ from the rate schedule by a few dollars below `$100,000`.
- The new `$400` minimum QBI deduction, exact Form 2210 and Schedule AI penalty calculations, and home office or vehicle methods.
- Lower rates on qualified dividends and capital gains. Interest and dividends are taxed here at ordinary rates.

Leaving out the minimum QBI deduction, credits and the lower dividend rates can only make the estimate higher than the real bill, which is the safe direction for a reserve.

## Input safety

- **One strict parser** (`parseDecimal` in `js/state.mjs`) guards every way a number enters, whether typed into a field, read from the URL hash, or imported from JSON. It accepts only digits with one optional fraction part and rejects empty strings, `NaN`, `Infinity`, `1e7`, `1e-7`, `0x10`, `50abc`, `.5`, `+5`, `1,000`, too many decimals and out-of-range values. Each rejection shows an inline error in English or Spanish while results keep the last valid value. Fields are `type="text"` with `inputmode="decimal"` so the browser never silently swallows bad text.
- **The URL hash** is written with a plain-decimal serializer that never emits scientific notation (`0.0001` stays `0.0001`) and round-trips exactly. Project names truncate by Unicode code point, never through a surrogate pair, and lone surrogates are replaced before encoding. Unknown keys are ignored, and invalid values or broken escapes fall back to the sample value with a visible notice instead of throwing.
- **CSV export** quotes every text cell and prefixes `'` to any text that starts with `=`, `+`, `-` or `@` (including full-width and minus-sign look-alikes), or a tab or carriage return, even after leading spaces, zero-width characters, bidi marks, BOMs or other invisible characters. Numbers are typed by the exporter and written plain. Schedule SE tax and Additional Medicare Tax stay on separate rows, the stress runway uses the same wording as the screen, and infeasible pricing values are `n/a` rather than blank or zero.
- **JSON import** refuses files over 256 KB, nesting deeper than six levels, any `__proto__`, `constructor` or `prototype` key at any depth, unknown fields, missing fields and wrong types, then builds a fresh state object from a whitelist.
- **The page** has a Content Security Policy with `default-src 'self'` and `connect-src 'none'`. All text goes into the DOM through `textContent`, and `innerHTML` is only used for chart SVG built from escaped strings.

## Run it

```
node tools/serve.mjs 8737
```

Then open `http://127.0.0.1:8737/`. Add `?selftest=1` to the URL, or press Run self-test, to run the deterministic in-page self-test (the same hand-worked golden vectors the Node suite uses).

## Tests

```
node --test --test-concurrency=1
node tests/browser-audit.mjs
```

| Suite | Count |
| --- | --- |
| Unit tests | 102 |
| Unit test files | 11 |
| Browser audit checks | 306 |
| Print PDFs checked | 10 (4 profiles x English and Spanish, plus a maximum-range scenario in both), each exactly 1 page |

The unit tests cover hand-worked tax vectors (the `$399` versus `$400` net earnings line, the OASDI cap boundary, dependent versus single deductions, state tax, quarterly thresholds and safe harbors), cash-flow conservation, cash-out detection and the vault schedule, pricing losses, infeasible rates and scope creep, safe-harbor, QBI phase-out and Additional Medicare Tax edges, the strict parser and plain-decimal hash round trip, Unicode-safe project names, stable sample keys, CSV injection defense, JSON validation, English and Spanish parity, chart layout and repository hygiene. `tests/readme-count.test.mjs` runs the rest of the suite with the TAP reporter and fails unless this table states the exact count, and the browser audit checks its own count the same way.

The browser audit starts a local server and a headless Chrome with a fresh empty profile in a new temp folder (deleted afterwards, Chrome closed with `Browser.close`). It drives the real page with real mouse and keyboard input at 1440x900, 820x1180 and 390x844 in English and Spanish across every tab and all four profiles. It checks horizontal overflow, touch targets of at least 44 px, text contrast of at least 4.5 to 1, Spanish mode with no leftover English, `getBBox` overlap and clipping of every SVG label, strict input errors, the URL reload round trip with `0.0001`, a 59-character plus emoji project name reload, stable sample-name localization after row deletion, conditional print data labels, safe-harbor and reserve labeling, Additional Medicare and QBI phase-out display, cash-out and pricing edge cases, CSV and JSON downloads, hostile JSON import, skip-link activation without hash loss, focused inputs clearing the fixed disclaimer at 320x568 in Spanish, keyboard tabs and focus rings, the self-test, reduced motion, tagged one-page PDFs in both languages, and zero console errors, page errors, failed requests or external requests.

## Files

| Path | Purpose |
| --- | --- |
| `index.html`, `styles.css` | Page shell, parchment and ink theme, print sheet |
| `js/tax-engine.mjs` | 2026 federal and state estimate, quarterly plan |
| `js/cashflow-engine.mjs` | Tax vault, runway buffer, owner pay, 60-day pause |
| `js/pricing-engine.mjs` | Minimum rate, project quote, scope creep |
| `js/state.mjs` | Field limits, strict parser, URL hash codec |
| `js/export.mjs` | CSV and JSON export and import |
| `js/i18n.mjs` | English and Spanish strings and formatting |
| `js/charts.mjs` | Inline SVG charts |
| `js/model.mjs`, `js/app.mjs` | Model glue and page controller |
| `js/golden.mjs`, `js/selftest.mjs` | Hand-worked vectors and the in-page self-test |
| `js/presets.mjs` | The four synthetic sample profiles |
| `tools/serve.mjs` | Tiny local static server |
| `tools/ascii-escape.py` | Keeps invisible characters out of source files |

## Sources

- [Rev. Proc. 2025-32, 2026 inflation adjustments](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf)
- [IRS IR-2025-103, tax inflation adjustments for tax year 2026](https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill)
- [SSA contribution and benefit base](https://www.ssa.gov/OACT/COLA/cbbdet.html)
- [IRS Schedule SE](https://www.irs.gov/forms-pubs/about-schedule-se-form-1040)
- [IRS Publication 501](https://www.irs.gov/publications/p501)
- [Instructions for Form 1040](https://www.irs.gov/instructions/i1040gi)
- [IRS Form 1040-ES](https://www.irs.gov/forms-pubs/about-form-1040-es)
- [IRS Publication 505](https://www.irs.gov/publications/p505)

## Assistance disclosure

Devin, an artificial intelligence coding assistant, helped prepare documentation and copy edits for this submission pass under human direction.

## License

MIT. Copyright (c) 2026 Aariv Patel.
