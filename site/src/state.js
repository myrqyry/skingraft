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
  },
  imports: [],              // imported skins: [{ id, name, author, files, ini, provenance }]
  sources: new Map(),       // filename -> import id (absent = procedural generated / excluded)
  iniOverrides: new Map(),  // "Section::Key" -> { section, key, value, importId }
};

export function cloneState(s = DEFAULT_STATE) {
  const copy = structuredClone({ ...s, imports: undefined, sources: undefined, iniOverrides: undefined });
  copy.imports = [];
  copy.sources = new Map(s.sources || []);
  copy.iniOverrides = new Map(s.iniOverrides || []);
  return copy;
}
