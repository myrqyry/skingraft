<!-- meristem-template:v1 -->
# Decisions

Record decisions only when the choice or its rationale is likely to matter later.

Use entries like:

## YYYY-MM-DD — Decision

**Decision:**  
**Why:**  
**Alternatives considered:**  
**Constraints / consequences:**  
**Evidence / references:**  
**Supersedes:** none

## 2026-12-29 — Multi-import mixer model + credits.ini v0.1 attribution (inspired by OsuSkinMixer)

**Decision:** Adopt a multi-import per-file source selection model (SkinGraft mixer tab) with union-surface export, imported skin.ini settings merge, and credits.ini v0.1 attribution format. No code copied; architecture inspiration from `rednir/OsuSkinMixer` (MIT, Godot/C#) adapted to zero-backend browser ESM.

**Why:** SkinGraft's existing mixer tab was a stub (info line only). OsuSkinMixer's option-tree taxonomy (`SkinOption.Default`), per-leaf mixing (`SkinMixerMachine`), ini merge/remnant removal (`SkinModifierMachine`), and `credits.ini` attribution (`OsuSkinCredits`) provide a complete transferable design. MIT license permits adaptation with attribution.

**Alternatives considered:** (1) Port OsuSkinMixer directly via WebAssembly — rejected: C#/Godot desktop runtime incompatibility with browser zero-backend goal. (2) Keep single-import all-or-nothing override — rejected: does not support multi-skin mixing, drops imported-only files on export, ignores imported skin.ini.

**Constraints / consequences:** SkinGraft stays browser-only; no filesystem access (desktop skins-folder management excluded). Asset generation remains procedural — no vendoring of OsuSkinMixer's `defaultskin` assets (ppy/osu-resources CC-BY-NC). Format compatibility: credits.ini v0.1 (OsuSkinMixer) used for round-trip attribution.

**Evidence / references:** OsuSkinMixer@master `091fb50e` (2026-10-12): `src/Models/SkinOptions/SkinOption.cs`, `src/Services/SkinMixerMachine.cs`, `src/Services/SkinModifierMachine.cs`, `src/Models/Osu/OsuSkinCredits.cs`. SkinGraft@1dd5d41 + this session: `site/src/mixer.js`, `site/src/state.js`, `site/src/ini.js`, `site/src/generators.js`, `site/src/main.js`, `scripts/verify-mixer.mjs`.

**Supersedes:** none
