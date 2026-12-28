export function hexToRgbTuple(hex, stateColors) {
  const clean = hex.replace("#", "");
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);

  // Apply global hue/saturation/brightness adjustments
  const { hueShift = 0, saturation = 100, brightness = 100 } = stateColors || {};
  if (hueShift !== 0 || saturation !== 100 || brightness !== 100) {
    let [h, s, l] = rgbToHsl(r, g, b);
    h = (h + hueShift / 360 + 1) % 1;
    s = Math.min(1, Math.max(0, s * (saturation / 100)));
    l = Math.min(1, Math.max(0, l * (brightness / 100)));
    [r, g, b] = hslToRgb(h, s, l);
  }
  return [Math.round(r), Math.round(g), Math.round(b)];
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255];
}

export function buildSkinIni(state) {
  const isInstafade = state.circle.fadeMode !== "standard";
  const combos = isInstafade ? [state.colors.combos[0]] : state.colors.combos;
  const overlap = isInstafade
    ? Math.round((state.circle.diameter2x * 1.25) / 2) // 100% of SD baked circle width
    : state.fonts.hitCircleOverlap;

  const lines = [
    "[General]",
    `Name: ${state.meta.name}`,
    `Author: ${state.meta.author}`,
    `Version: ${state.meta.version}`,
    "AnimationFramerate: 60",
    `CursorRotate: ${state.cursor.rotate ? 1 : 0}`,
    `CursorExpand: ${state.cursor.expand ? 1 : 0}`,
    `CursorCentre: ${state.cursor.centre ? 1 : 0}`,
    `HitCircleOverlayAboveNumber: ${state.circle.overlayAboveNumber ? 1 : 0}`,
    "SliderBallFlip: 0",
    `AllowSliderBallTint: ${state.colors.allowSliderBallTint ? 1 : 0}`,
    "LayeredHitSounds: 1",
    "",
    "[Colours]",
    ...combos.map((c, idx) => `Combo${idx + 1}: ${hexToRgbTuple(c, state.colors).join(",")}`),
    `SliderBorder: ${hexToRgbTuple(state.colors.sliderBorder).join(",")}`,
    `SliderTrackOverride: ${hexToRgbTuple(state.colors.sliderTrack).join(",")}`,
    "",
    "[Fonts]",
    "HitCirclePrefix: default",
    `HitCircleOverlap: ${overlap}`,
    "ScorePrefix: score",
    `ScoreOverlap: ${state.fonts.scoreOverlap}`,
    "ComboPrefix: score",
    `ComboOverlap: ${state.fonts.scoreOverlap}`,
    "",
  ];
  return lines.join("\r\n");
}

export function buildSkinInfoJson(state) {
  return JSON.stringify({
    Name: state.meta.name,
    Creator: state.meta.author,
    InstantiationInfo: "osu.Game.Skinning.LegacySkin, osu.Game",
  }, null, 2);
}
