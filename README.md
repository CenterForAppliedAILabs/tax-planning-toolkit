# Tax Planning Toolkit

A self-contained, offline-capable retirement tax planning suite: browser-based, no build step, no dependencies, no server. Everything runs in the page; saved scenarios, notes, and the theme preference persist in the browser's local storage only.

**Live site:** https://centerforappliedailabs.github.io/tax-planning-toolkit/

## The tools

| Page | What it does |
|---|---|
| [Launch page](https://centerforappliedailabs.github.io/tax-planning-toolkit/) | Front door with a card for each tool and the shared disclaimer |
| [Tax Planner](https://centerforappliedailabs.github.io/tax-planning-toolkit/tax-calculator-2026.html) | The engine: full federal + state estimate (TY2026), Schedule-D netting, Solo 401(k), QCDs, RMD schedule, ACA premium tax credit with advance-credit payback, prepayments & safe harbor, effective-vs-marginal rates, fill-the-bracket room finder, scenario comparison with notes, tax-pro export with a raw data-only section |
| [Tax Tutor](https://centerforappliedailabs.github.io/tax-planning-toolkit/tax-tutor.html) | Interactive lessons with hands-on labs (brackets, conversion cost, gain stacking, Social Security, ACA credit, state comparison), notes, and an export |
| [US Tax Deep Dive](https://centerforappliedailabs.github.io/tax-planning-toolkit/us-tax-deep-dive-2026.html) | The written reference: 2026 parameter tables with sources, Form 1040 crosswalk, five states (UT·WY·ID·NV·AZ), planning playbook |
| [README & Runbook](https://centerforappliedailabs.github.io/tax-planning-toolkit/readme.html) | System guide for humans and future AI agents: architecture, annual update runbook, test recipe, war stories, changelog |

## Development

No build, no dependencies. Edit the HTML files and open them in a browser.

Before pushing, run the engine regression harness (325+ assertions; it evals the calculator's real script under a DOM stub, verifies the golden scenarios, the tutor's duplicated constants, the deep-dive's figures, and every local link):

```bash
node test-engine.js
```

CI (`.github/workflows/deploy.yml`) runs the same harness on every push to `main` and deploys to GitHub Pages only when it passes.

## Annual update

`readme.html` §3 is the runbook: gather sources, update the calculator's `T` constants, re-run the golden expectations in `test-engine.js`, sweep the prose, re-link. The harness catches drift between the calculator, tutor, and deep-dive.

---

© 2026 [Applied AI Labs](https://www.appliedailabs.com) · Educational estimates only — not tax, legal, or investment advice.
