<!-- meristem-template:v1 -->
# Project

## Purpose

SkinGraft is a zero-backend browser studio for building `osu!stable` and `osu!lazer` skins. It runs entirely in the browser: generate `@2x` HD and SD PNG sprites (256×256 hitcircles, instafade `default-1..9` digits, cursor, and healthbar/HUD assets), synthesize WAV hitsounds, and produce synchronized `skin.ini` (v2.7) and `skininfo.json` descriptors plus `.osk` import/export.

## Invariants

- No backend or server-side generation: preview, sprite/sound synthesis, INI/JSON generation, packaging, and import/export are client-side.
- The output surface is osu!-specific and stable: `@2x`/SD PNG sprites, instafade digits, WAV hitsounds, `skin.ini` v2.7, `skininfo.json`, and `.osk` packages.
- `skin.ini` and `skininfo.json` must stay synchronized for a given skin state.
- `site/` is the source of truth; `dist/` is generated output and is ignored by git.

## Architecture and boundaries

- `site/index.html`, `site/styles.css` — UI shell: tabs for circles/instafade, colors/sliders, numbers/fonts, cursor/followpoints, healthbar/judgements, audio/lazer, and mixer/files; gameplay preview canvas, sprite grid, and `skin.ini`/`skininfo.json` panes, gallery, and lightbox.
- `site/src/` — ES-module runtime: `generators.js` (orchestration + PNG encoding), `theme.js` + `renderers/` (shared drawing primitives and per-domain sprite renderers: std/taiko/catch/mania), `catalog.js` (declarative sprite registry), `ini.js`, `main.js`, `mixer.js`, `preview.js`, `state.js`, `wav.js`, `zip.js`.
- `site/public/` — static files copied into `dist/` (`.nojekyll`, screenshots and `manifest.json`).
- `scripts/capture-showcase.mjs`, `scripts/verify-showcase.mjs` — Playwright capture and PNG/manifest verification.
- `dist/` — built static site; `showcase:build` copies `site/` to `dist/`, copies screenshots out of `site/public/screenshots` to `dist/screenshots`, removes `dist/public`, and writes `dist/.nojekyll`.
- `.github/workflows/pages.yml` — GitHub Pages build, verification, smoke test, and deployment.
- Boundaries: no backend service, database, or build-time generation step; the browser is both the runtime and the target deployment artifact.

## Known-good workflows

- Install: `pnpm install --frozen-lockfile`; `pnpm exec playwright install --with-deps chromium` (or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an existing Chromium).
- Capture: `pnpm showcase:capture` — serves `site/`, launches headless Chromium, writes `hero-studio.png`, `instafade-sheet.png`, `ini-lazer-config.png`, and `manifest.json` into `site/public/screenshots/`.
- Verify: `pnpm showcase:verify` — validates manifest entries against disk, PNG dimensions, rejects duplicate/empty/orphaned screenshots, and checks full/center luminance variance.
- Mixer regression: `pnpm mixer:verify` — functional test of multi-import per-file source selection, union export, `skin.ini` merge, `credits.ini` attribution, and import removal.
- Catalog gate: `pnpm catalog:verify` — validates sprite registry uniqueness, group/mode/category validity, and mixer categorization consistency.
- Build: `pnpm showcase:build` — rebuilds `dist/` from `site/`, copies screenshots, removes `dist/public`, writes `dist/.nojekyll`.
- Preview: `pnpm showcase:preview` — serves `dist/` on port 4173 via `npx --yes serve dist -l 4173`.
- Deploy: GitHub Pages workflow on pushes to `main` touching `site/**`, `scripts/**`, `package.json`, or the workflow, plus `workflow_dispatch`; installs dependencies, captures, verifies, runs mixer regression, builds, smoke-tests, then deploys `dist/`.

## Verification

- `pnpm showcase:verify` is the local asset gate: manifest entries must exist, PNG dimensions must match, duplicate/empty/orphaned screenshots are rejected, and luminance variance checks must pass.
- CI additionally smoke-tests `dist/` under the repository subpath (`/{repo}/?frozen=1`) at `1280×720` and `390×844` for console/page/HTTP errors, horizontal overflow, and broken images.
- No unit-test suite was identified in the bounded inspection for the generator, INI, WAV, or zip modules; verification centers on capture/verify/build and Playwright smoke checks.

## Open structural uncertainty

- `README.md` is untracked in the working tree and is currently the most complete project-identity document, but it is not committed. Decide whether to commit it.
- No ADR or architecture decision record exists; consequential choices are currently documented only in the README and commit history.
- Determinism/regression coverage for generator output beyond the screenshot and manifest checks was not established during provisioning.
