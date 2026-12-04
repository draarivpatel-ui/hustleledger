# HustleLedger Devpost submission

## Inspiration

Youth income rarely arrives on a payroll schedule. A teen might finish a website, tutor a few students, sell digital assets or mow lawns, then face four connected decisions with no pay stub to guide them: what to set aside for tax, what to pay themselves, how much runway to keep, and what to charge next time. HustleLedger began with that practical problem.

## What it does

HustleLedger is an offline, bilingual English and Spanish money workbench for teens with freelance, gig, tutoring, creator or route-based income. It turns a 12-month income and expense plan into a 2026 federal and state tax estimate, a per-payment tax set-aside, a three-bucket cash split, steady owner pay, a 60-day client-pause runway test, minimum hourly and project pricing, and a real-pay-per-hour check for scope creep.

The page includes four clearly labeled synthetic sample profiles, a URL hash for saving and sharing, CSV and JSON export, JSON import validation, and a one-page printable action sheet. There is no account, server, tracking or network call. A new Run 30s Judge Demo button sits above the fold, loads a realistic W-2 plus weekend tutoring tax-cliff scenario, runs the real 2026 Schedule SE, QBI and Form 1040-ES engines, and fills a live verdict card with the per-payout reserve, QBI tax saved, quarterly installment and total reserve.

## How we built it

The project is a static HTML, CSS and JavaScript application with zero dependencies. Amounts are held as integer cents, one strict decimal parser guards typed input, URL data and imported JSON, and a whitelist rebuilds imported state. CSV text is escaped against spreadsheet formula injection. A Content Security Policy uses `connect-src 'none'`, and the same hand-worked vectors power the Node tests and the in-page self-test.

Devin, an artificial intelligence coding assistant, helped prepare the submission narrative and copy edits under human direction.

## Challenges

The tax model had to be useful without pretending to be a filing product. The Schedule SE threshold uses net earnings of `$400` or more, dependent and single standard deductions differ, the qualified business income deduction phases out, Additional Medicare Tax has its own threshold, and estimated payments use a simplified safe-harbor explanation rather than a penalty guarantee. The Form 1040-ES line is framed around the `$1,000` balance-after-withholding threshold.

The product challenges were just as important. English and Spanish strings needed parity, sample data had to stay labeled as synthetic, hostile input had to fail safely, charts had to remain accessible, and the printed action sheet had to fit one page.

## Accomplishments

HustleLedger connects tax, cash flow, runway and pricing in one place instead of treating them as separate calculators. It explains the assumptions next to the numbers, keeps every input local to the browser, works in English and Spanish, and prints a focused action sheet. The project avoids fabricated user outcomes and presents itself as an educational planning estimator, not licensed tax or legal advice.

## What we learned

A conservative estimator can be more helpful than a false precision calculator. Leaving out credits and some preferential rates may overestimate a reserve, but it avoids encouraging a young earner to under-save. We also learned that validation, copy and print layout are core product features for finance tools, not finishing details.

## What's next

Next steps are more editable what-if comparisons, additional state estimate options, clearer explanations of household and dependent edge cases, and more print scenarios while keeping the offline one-page constraint.
