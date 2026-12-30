# SkinCraft

Zero-backend browser studio for building `osu!stable` and `osu!lazer` skins. Generates `@2x` HD and SD PNG sprites (256×256 hitcircles, instafade `default-1..9` digits, cursor, and healthbar/HUD assets), synthesized WAV hitsounds, synchronized `skin.ini` (v2.7) and `skininfo.json` descriptors, and import/export `.osk` packages entirely client-side.

## Prerequisites

- Node.js (CI uses Node 22)
- `pnpm` (CI uses pnpm 9)
- Chromium for screenshot capture and smoke checks (install via Playwright, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a local Chromium binary)

## Install

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install --with-deps chromium
```

If using an existing system Chromium, skip the Playwright browser install and pass `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/path/to/chromium` when running `showcase:capture`.

## Scripts

All scripts are defined in `package.json`:

| Command | Action |
| --- | --- |
| `pnpm showcase:capture` | Runs `scripts/capture-showcase.mjs`. Serves `site/`, launches headless Chromium (`1280×720` @ `2x`), captures `hero-studio.png`, `instafade-sheet.png`, and `ini-lazer-config.png` into `site/public/screenshots/`, and writes `manifest.json` with dimensions and SHA-256 hashes. |
| `pnpm showcase:verify` | Runs `scripts/verify-showcase.mjs`. Validates `manifest.json` entries against disk files, checks PNG dimensions, rejects duplicate/empty/orphaned screenshots, and checks full/center luminance variance. |
| `pnpm mixer:verify` | Runs `scripts/verify-mixer.mjs`. Functional regression test for the multi-import mixer: verifies per-file source selection, union export, skin.ini merge, credits.ini attribution, and import removal. |
| `pnpm showcase:build` | Rebuilds `dist/` from `site/`, copies `site/public/screenshots` to `dist/screenshots`, removes `dist/public`, and writes `dist/.nojekyll`. |
| `pnpm showcase:preview` | Serves `dist/` locally on port `4173` (`npx --yes serve dist -l 4173`). |

## Repository layout

- `site/index.html`, `site/styles.css` — studio UI shell, gameplay preview canvas, sprite sheet grid, `skin.ini`/`skininfo.json` panes, showcase gallery, and lightbox.
- `site/src/` — ES module runtime (`generators.js`, `ini.js`, `main.js`, `mixer.js`, `preview.js`, `state.js`, `wav.js`, `zip.js`).
- `site/public/` — static files copied into `dist/` (`.nojekyll`, `screenshots/` captures and `manifest.json`).
- `scripts/capture-showcase.mjs`, `scripts/verify-showcase.mjs`, `scripts/verify-mixer.mjs` — Playwright capture, PNG/manifest verification, and mixer regression scripts.
- `dist/` — built static site output.
- `.github/workflows/pages.yml` — GitHub Pages build, verification, and deployment workflow.

## Mixing imported skins

Imported `.osk` files appear in the **Mixer & Files** tab, where each file can be sourced procedurally or from any imported skin. Exports include the union of imported + procedural files (nothing imported is silently dropped), imported `skin.ini` settings can be applied on top of generated settings, and exports generate `credits.ini` attributing every imported file to its source skin (including prior authors when re-importing mixed skins). Desktop-only features (skins-folder discovery, delete/hide) are intentionally out of scope — SkinCraft stays zero-backend and client-side.

## Deployment

`.github/workflows/pages.yml` runs on pushes to `main` touching `site/**`, `scripts/**`, `package.json`, or the workflow file itself, and on `workflow_dispatch`. The `build` job installs dependencies with `pnpm install --frozen-lockfile`, installs Playwright Chromium, runs `showcase:capture`, `showcase:verify`, and `showcase:build`, then smoke-checks `dist/` under the repository subpath (`/{repo}/?frozen=1`) at `1280×720` and `390×844` for console/page/HTTP errors, horizontal overflow, and broken images. The `deploy` job publishes `dist/` to GitHub Pages.
