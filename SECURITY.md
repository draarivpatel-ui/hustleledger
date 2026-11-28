# Security policy

## Reporting a vulnerability

Use the private GitHub Security Advisory form at [Report a vulnerability](https://github.com/draarivpatel-ui/hustleledger/security/advisories/new). Do not open a public issue, pull request or discussion with exploit details.

Never include a live secret, token, cookie, private key, victim hostname or proprietary payload in a report. Use synthetic values and redacted transcripts.

## Supported versions

| Version | Status |
| --- | --- |
| latest `main` | Supported |

Security fixes are applied to the latest state of the default branch.

## Scope

This policy covers the static HustleLedger browser application and its Node tests, including cash-flow modeling, tax estimates, pricing, chart generation, translated interface text, saved or shared state, file imports and generated CSV, JSON or printable reports.

In scope:

- A cross-site scripting or HTML injection path through business inputs, client or invoice labels, imported state, translated text, chart output or rendered report content.
- A state decoder, import parser or validation flaw that bypasses documented bounds, corrupts another planning state or executes attacker-controlled code.
- A generated CSV, JSON, Markdown, print or report export flaw that makes generated output execute a formula or script when opened.
- A financial-data persistence or sharing flaw that exposes one user's entered information to another user of the same browser profile.
- A checksum, digest or determinism verification bypass that makes altered output validate as untampered.

Out of scope:

- Browser vulnerabilities, operating system compromise or physical access to the machine.
- Damage caused by modified copies of the static application that do not come from this repository.
- Tax, legal or financial accuracy without a security impact.
- Denial of service that only affects the attacker's own browser tab.

## Coordinated disclosure

- Acknowledgment: within 3 business days.
- Initial triage: within 14 calendar days.
- Fix or mitigation target: within 90 calendar days for confirmed reports.
- Coordinated public disclosure: up to 90 days by default, adjusted by mutual agreement when exploitation or user risk requires a different date.
