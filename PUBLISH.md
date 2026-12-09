# Publication runbook — GitHub + GitHub Pages

This folder is published as **https://github.com/CenterForAppliedAILabs/tax-planning-toolkit**
and served by GitHub Pages at **https://centerforappliedailabs.github.io/tax-planning-toolkit/**.

## Why it works with zero changes to the site

- Static files only; `index.html` sits at the repo root; no build step.
- Every link is *relative* (`index.html`, `tax-tutor.html`, …), so the site works unchanged
  under Pages' `/tax-planning-toolkit/` subpath.
- `.nojekyll` disables Jekyll processing.

## What deploys (and what doesn't)

`.gitignore` keeps `*.zip` archives and temp files out of the repo, so the Pages artifact is
exactly the five pages + `test-engine.js` + this documentation.

## CI → Pages pipeline (`.github/workflows/deploy.yml`)

On every push to `main` (or manual "Run workflow"):

1. `actions/checkout` pulls the repo.
2. `node test-engine.js` runs the regression harness — **a failure blocks the deploy**.
3. `actions/configure-pages` + `upload-pages-artifact` + `deploy-pages` publish the site atomically.

Requirements that were set once: org repo created (or approved) by an owner; if Actions lack
write access: Settings → Actions → General → Workflow permissions → "Read and write".

## First deployment (done once)

```bash
git init -b main
git add -A
git commit -m "Initial publication: Tax Planning Toolkit"
gh repo create CenterForAppliedAILabs/tax-planning-toolkit --public --source . --remote origin --push
gh api -X POST repos/CenterForAppliedAILabs/tax-planning-toolkit/pages -f build_type=workflow
gh run watch   # or check the Actions tab
```

## Redeployment after any edit

```bash
git add -A && git commit -m "describe the change" && git push
```

The workflow tests and deploys automatically. Watch progress in the repo's Actions tab.

## Operational notes

- **Local storage is per-origin.** Scenarios, notes, and theme saved while opening the files
  locally (`file://`) do not appear on the `github.io` copy — the published site keeps its own
  saved data from each visitor's browser.
- **Private repos** would require a paid org plan for Pages; this repo is public.
- **Custom domain** (optional): add a `CNAME` file with e.g. `tools.appliedailabs.com` and a
  DNS CNAME record pointing at `centerforappliedailabs.github.io`, then set it in
  Settings → Pages. The links stay relative, so no other change is needed.
- **Before making changes public:** personal references in the prose were generalized
  (the README footer and the "future Todd" runbook note).
