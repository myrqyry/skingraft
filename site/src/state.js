export const DEFAULT_STATE = {
  meta: {
    name: "SkinGraft Studio v1.0",
    author: "SkinGraft",
    version: "2.7",
    lazerCompatible: true,
    includeSD: true,
    includeHitsounds: true,
    includeLazerSprites: true,
    silentSliderSlides: true,
  },
  circle: {
    diameter2x: 236, // 236x236 @2x inside 256x256 hitbox (skinship recommended)
    borderWidth: 18,
    fillOpacity: 0.72,
    fillGradient: "radial", // none | linear | radial
    bevelStyle: "soft",     // none | soft | crisp
    glowOpacity: 0.35,
    innerRing: true,
    innerRingSize: 68,
    overlayAboveNumber: true,
    approachWidth: 10,
    fadeMode: "standard",   // standard | instafade | triplestack
  },
  colors: {
    combos: ["#58c4ff", "#ff66aa", "#8ae9b4", "#ffce6b"],
    sliderBorder: "#d2e0f5",
    sliderTrack: "#10141e",
    allowSliderBallTint: true,
    hueShift: 0,
    saturation: 100,
    brightness: 100,
  },
  fonts: {
    family: "system-ui, -apple-system, sans-serif",
    customFontName: "",
    defaultSize: 88,
    defaultWeight: 800,
    defaultOutline: 6,
    defaultShadow: 8,
    defaultStyle: "numbers", // numbers | dots | blank
    hitCircleOverlap: 10,
    scoreSize: 72,
    scoreOverlap: 4,
  },
  cursor: {
    size2x: 112,
    coreRadius: 16,
    ringWidth: 8,
    color: "#58c4ff",
    coreColor: "#ffffff",
    trailMode: "standard", // standard | long_additive
    trailSize2x: 72,
    rotate: false,
    expand: false,
    centre: true,
    followpointFrames: 8,
    followpointColor: "#ffffff",
  },
  hud: {
    username: "Player",
    accent: "#ff66aa",
    bgColor: "#141824",
    widescreenFrame: false,
    judgementStyle: "minimal", // minimal | classic | hidden300
    sliderFollowOpacity: 0.85,
  },
  audio: {
    preset: "clean_click", // clean_click | soft_thock | crisp_synth
    volume: 0.8,
  },
  modes: {
    includeTaiko: false,
    includeCatch: false,
    includeMania: false,
    taikoDon: "#ff66aa",
    taikoKat: "#58c4ff",
    maniaKeys: 4,             // 4 | 7
    maniaStyle: "bars",       // bars | circles | arrows
    catchHyperDash: "#ff4466",
    previewMode: "osu",       // osu | taiko | catch | mania
    taiko: {
      enabled: false,
      donColor: "#ff66aa",
      katColor: "#58c4ff",
      rimColor: "#ffffff",
      rimWidth: 16,
      glowStrength: 0.45,
      noteScale: 1.0,
      bigNoteScale: 1.25,
      drumInnerColor: "#ff66aa",
      drumOuterColor: "#58c4ff",
      railColor: "#ff66aa",
      includePippidon: true,
      pippidonBodyColor: "#ff66aa",
      pippidonAccentColor: "#58c4ff",
      pippidonScale: 1.0,
    },
    catch: {
      enabled: false,
      appleColor: "#ff66aa",
      pearColor: "#8ae9b4",
      grapesColor: "#a78bfa",
      orangeColor: "#ffce6b",
      bananasColor: "#ffe066",
      dropColor: "#58c4ff",
      rimWidth: 16,
      glowStrength: 0.35,
      hyperDashColor: "#ff4466",
      hyperDashGlow: 0.6,
      catcherColor: "#58c4ff",
      catcherBodyColor: "#1e263b",
      catcherAccentColor: "#ff66aa",
      catcherScale: 1.0,
      railColor: "#ff4466",
    },
    mania: {
      enabled: false,
      keys: 4,                // 4 | 7
      style: "bars",          // bars | circles | arrows
      columnWidth: 68,
      hitPosition: 402,
      noteHeight: 44,
      noteColor1: "#58c4ff",
      noteColor2: "#ff66aa",
      noteColorS: "#ffce6b",
      keyPressColor: "#ffffff",
      borderWidth: 4,
      glowStrength: 0.55,
      stageBorderColor: "#ff66aa",
      judgementLineColor: "#d2e0f5",
    },
  },
  imports: [],              // imported skins: [{ id, name, author, files, ini, provenance }]
  sources: new Map(),       // filename -> import id (absent = procedural generated / excluded)
  iniOverrides: new Map(),  // "Section::Key" -> { section, key, value, importId }
};

export function syncModeCompat(modes) {
  if (!modes || typeof modes !== "object") return modes;
  if (!modes.taiko) modes.taiko = structuredClone(DEFAULT_STATE.modes.taiko);
  if (!modes.catch) modes.catch = structuredClone(DEFAULT_STATE.modes.catch);
  if (!modes.mania) modes.mania = structuredClone(DEFAULT_STATE.modes.mania);

  modes.includeTaiko = Boolean(modes.taiko.enabled);
  modes.taikoDon = modes.taiko.donColor;
  modes.taikoKat = modes.taiko.katColor;
  if (modes.taiko.includePippidon === undefined) modes.taiko.includePippidon = true;
  if (!modes.taiko.pippidonBodyColor) modes.taiko.pippidonBodyColor = modes.taiko.donColor || "#ff66aa";
  if (!modes.taiko.pippidonAccentColor) modes.taiko.pippidonAccentColor = modes.taiko.katColor || "#58c4ff";
  if (modes.taiko.pippidonScale === undefined) modes.taiko.pippidonScale = 1.0;

  modes.includeCatch = Boolean(modes.catch.enabled);
  modes.catchHyperDash = modes.catch.hyperDashColor;
  if ("catcherWidth" in modes.catch) delete modes.catch.catcherWidth;
  if (!modes.catch.bananasColor) modes.catch.bananasColor = "#ffe066";
  if (!modes.catch.catcherBodyColor) modes.catch.catcherBodyColor = "#1e263b";
  if (!modes.catch.catcherAccentColor) modes.catch.catcherAccentColor = "#ff66aa";
  if (modes.catch.catcherScale === undefined) modes.catch.catcherScale = 1.0;

  modes.includeMania = Boolean(modes.mania.enabled);
  modes.maniaKeys = Number(modes.mania.keys) === 7 ? 7 : 4;
  modes.maniaStyle = modes.mania.style || "bars";
  return modes;
}

export function cloneState(s = DEFAULT_STATE) {
  const copy = structuredClone({ ...s, imports: undefined, sources: undefined, iniOverrides: undefined });
  syncModeCompat(copy.modes);
  copy.imports = [];
  copy.sources = new Map(s.sources || []);
  copy.iniOverrides = new Map(s.iniOverrides || []);
  return copy;
}
