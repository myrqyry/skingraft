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

  const sections = new Map();
  const put = (section, key, value) => {
    if (!sections.has(section)) sections.set(section, []);
    sections.get(section).push([key, String(value)]);
  };

  put("General", "Name", state.meta.name);
  put("General", "Author", state.meta.author);
  put("General", "Version", state.meta.version);
  put("General", "AnimationFramerate", 60);
  put("General", "CursorRotate", state.cursor.rotate ? 1 : 0);
  put("General", "CursorExpand", state.cursor.expand ? 1 : 0);
  put("General", "CursorCentre", state.cursor.centre ? 1 : 0);
  put("General", "HitCircleOverlayAboveNumber", state.circle.overlayAboveNumber ? 1 : 0);
  put("General", "SliderBallFlip", 0);
  put("General", "AllowSliderBallTint", state.colors.allowSliderBallTint ? 1 : 0);
  put("General", "LayeredHitSounds", 1);

  combos.forEach((c, idx) => put("Colours", `Combo${idx + 1}`, hexToRgbTuple(c, state.colors).join(",")));
  put("Colours", "SliderBorder", hexToRgbTuple(state.colors.sliderBorder).join(","));
  put("Colours", "SliderTrackOverride", hexToRgbTuple(state.colors.sliderTrack).join(","));

  put("Fonts", "HitCirclePrefix", "default");
  put("Fonts", "HitCircleOverlap", overlap);
  put("Fonts", "ScorePrefix", "score");
  put("Fonts", "ScoreOverlap", state.fonts.scoreOverlap);
  put("Fonts", "ComboPrefix", "score");
  put("Fonts", "ComboOverlap", state.fonts.scoreOverlap);

  const modes = state.modes || {};
  if (modes.includeCatch) {
    const hd = hexToRgbTuple(modes.catchHyperDash || "#ff4466", state.colors).join(",");
    const ai = hexToRgbTuple(state.colors.combos[0], state.colors).join(",");
    put("CatchTheBeat", "HyperDash", hd);
    put("CatchTheBeat", "HyperDashFruit", hd);
    put("CatchTheBeat", "HyperDashAfterImage", ai);
  }

  for (const [, ov] of state.iniOverrides || []) {
    if (!sections.has(ov.section)) sections.set(ov.section, []);
    const list = sections.get(ov.section);
    const existing = list.findIndex(([k]) => k === ov.key);
    if (existing >= 0) list[existing] = [ov.key, String(ov.value)];
    else list.push([ov.key, String(ov.value)]);
  }

  const lines = [];
  for (const [section, entries] of sections) {
    lines.push(`[${section}]`);
    for (const [key, value] of entries) lines.push(`${key}: ${value}`);
    lines.push("");
  }

  if (modes.includeMania) {
    const c = state.colors.combos;
    const rgb = (hex) => hexToRgbTuple(hex, state.colors).join(",");
    const c1 = rgb(c[0] || "#58c4ff");
    const c2 = rgb(c[1] || "#ff66aa");
    const c3 = rgb(c[2] || "#8ae9b4");
    const c4 = rgb(c[3] || "#ffce6b");
    const kCount = Number(modes.maniaKeys) === 7 ? 7 : 4;

    const mb = kCount === 7
      ? {
          keys: 7,
          widths: "52,52,52,56,52,52,52",
          colours: [c1, c2, c1, c4, c1, c2, c1],
        }
      : {
          keys: 4,
          widths: "68,68,68,68",
          colours: [c1, c2, c2, c1],
        };

    lines.push("[Mania]");
    lines.push(`Keys: ${mb.keys}`);
    lines.push(`ColumnStart: 136`);
    lines.push(`ColumnWidth: ${mb.widths}`);
    lines.push(`HitPosition: 402`);
    lines.push(`JudgementLine: 1`);
    lines.push(`ScorePosition: 325`);
    lines.push(`ComboPosition: 111`);
    lines.push(`LightFramePerSecond: 60`);
    lines.push(`ColourJudgementLine: ${rgb(state.colors.sliderBorder)}`);
    lines.push(`ColourKeyWarning: ${c3}`);
    lines.push(`ColourBreak: 255,0,0`);
    mb.colours.forEach((col, i) => lines.push(`Colour${i + 1}: ${col}`));
    lines.push("");
  }

  return lines.join("\r\n");
}

export function buildSkinInfoJson(state) {
  return JSON.stringify({
    Name: state.meta.name,
    Creator: state.meta.author,
    InstantiationInfo: "osu.Game.Skinning.LegacySkin, osu.Game",
  }, null, 2);
}
