const rgbTupleCache = new Map();

export function hexToRgbTuple(hex, stateColors) {
  const { hueShift = 0, saturation = 100, brightness = 100 } = stateColors || {};
  const key = `${hex}|${hueShift}|${saturation}|${brightness}`;
  const cached = rgbTupleCache.get(key);
  if (cached) return cached;
  const clean = hex.replace("#", "");
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);

  // Apply global hue/saturation/brightness adjustments
  if (hueShift !== 0 || saturation !== 100 || brightness !== 100) {
    let [h, s, l] = rgbToHsl(r, g, b);
    h = (h + hueShift / 360 + 1) % 1;
    s = Math.min(1, Math.max(0, s * (saturation / 100)));
    l = Math.min(1, Math.max(0, l * (brightness / 100)));
    [r, g, b] = hslToRgb(h, s, l);
  }
  const result = Object.freeze([Math.round(r), Math.round(g), Math.round(b)]);
  if (rgbTupleCache.size > 512) rgbTupleCache.clear();
  rgbTupleCache.set(key, result);
  return result;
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

function reconstructManiaBlock(state, group) {
  const imp = (state.imports || []).find((i) => i.id === group.importId);
  const node = imp?.ini?.get("Mania");
  if (!node) return null;
  const blocks = Array.isArray(node) ? node : [node];
  const source = blocks[group.block - 1];
  if (!source) return null;
  const entries = [...source.entries()].map(([k, v]) => [k, String(v)]);
  for (const ov of group.overrides) {
    const existing = entries.findIndex(([k]) => k === ov.key);
    if (existing >= 0) entries[existing] = [ov.key, String(ov.value)];
    else entries.push([ov.key, String(ov.value)]);
  }
  return entries;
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
  put("Colours", "SliderBorder", hexToRgbTuple(state.colors.sliderBorder, state.colors).join(","));
  put("Colours", "SliderTrackOverride", hexToRgbTuple(state.colors.sliderTrack, state.colors).join(","));

  put("Fonts", "HitCirclePrefix", "default");
  put("Fonts", "HitCircleOverlap", overlap);
  put("Fonts", "ScorePrefix", "score");
  put("Fonts", "ScoreOverlap", state.fonts.scoreOverlap);
  put("Fonts", "ComboPrefix", "score");
  put("Fonts", "ComboOverlap", state.fonts.scoreOverlap);

  const modes = state.modes || {};
  const catchCfg = modes.catch || {};
  const maniaCfg = modes.mania || {};
  const catchEnabled = catchCfg.enabled !== undefined ? Boolean(catchCfg.enabled) : Boolean(modes.includeCatch);
  const maniaEnabled = maniaCfg.enabled !== undefined ? Boolean(maniaCfg.enabled) : Boolean(modes.includeMania);

  if (catchEnabled) {
    const hd = hexToRgbTuple(catchCfg.hyperDashColor || modes.catchHyperDash || "#ff4466", state.colors).join(",");
    const ai = hexToRgbTuple(catchCfg.catcherColor || state.colors.combos[0] || "#58c4ff", state.colors).join(",");
    put("CatchTheBeat", "HyperDash", hd);
    put("CatchTheBeat", "HyperDashFruit", hd);
    put("CatchTheBeat", "HyperDashAfterImage", ai);
  }

  const maniaOverrides = [];
  const maniaBlockGroups = new Map();
  for (const [, ov] of state.iniOverrides || []) {
    if (ov.section === "Mania") {
      if (ov.block > 0) {
        const groupKey = `${ov.importId}::${ov.block}`;
        if (!maniaBlockGroups.has(groupKey)) {
          maniaBlockGroups.set(groupKey, { importId: ov.importId, block: ov.block, overrides: [] });
        }
        maniaBlockGroups.get(groupKey).overrides.push(ov);
      } else {
        maniaOverrides.push(ov);
      }
      continue;
    }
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

  if (maniaEnabled) {
    const c = state.colors.combos;
    const rgb = (hex) => hexToRgbTuple(hex, state.colors).join(",");
    const c1 = rgb(maniaCfg.noteColor1 || c[0] || "#58c4ff");
    const c2 = rgb(maniaCfg.noteColor2 || c[1] || "#ff66aa");
    const cS = rgb(maniaCfg.noteColorS || c[3] || "#ffce6b");
    const kCount = Number(maniaCfg.keys ?? modes.maniaKeys) === 7 ? 7 : 4;
    const colW = Math.max(32, Math.min(120, Math.round(Number(maniaCfg.columnWidth) || (kCount === 7 ? 52 : 68))));
    const hitPos = Math.max(240, Math.min(480, Math.round(Number(maniaCfg.hitPosition) || 402)));
    const stageCol = rgb(maniaCfg.stageBorderColor || state.hud.accent || "#ff66aa");
    const judgeCol = rgb(maniaCfg.judgementLineColor || state.colors.sliderBorder || "#d2e0f5");
    const pressCol = rgb(maniaCfg.keyPressColor || "#ffffff");

    const mb = kCount === 7
      ? {
          keys: 7,
          widths: `${colW},${colW},${colW},${colW + 4},${colW},${colW},${colW}`,
          colours: [c1, c2, c1, cS, c1, c2, c1],
        }
      : {
          keys: 4,
          widths: `${colW},${colW},${colW},${colW}`,
          colours: [c1, c2, c2, c1],
        };

    const maniaEntries = [
      ["Keys", mb.keys],
      ["ColumnStart", 136],
      ["ColumnWidth", mb.widths],
      ["HitPosition", hitPos],
      ["JudgementLine", 1],
      ["ScorePosition", 325],
      ["ComboPosition", 111],
      ["LightFramePerSecond", 60],
      ["ColourColumnLine", stageCol],
      ["ColourJudgementLine", judgeCol],
      ["ColourKeyWarning", pressCol],
      ["ColourBreak", "255,0,0"],
      ...mb.colours.map((col, i) => [`Colour${i + 1}`, col]),
    ];
    for (const ov of maniaOverrides) {
      const existing = maniaEntries.findIndex(([k]) => k === ov.key);
      if (existing >= 0) maniaEntries[existing] = [ov.key, String(ov.value)];
      else maniaEntries.push([ov.key, String(ov.value)]);
    }
    lines.push("[Mania]");
    for (const [key, value] of maniaEntries) lines.push(`${key}: ${value}`);
    lines.push("");
  }

  if (!maniaEnabled && maniaOverrides.length > 0) {
    lines.push("[Mania]");
    for (const ov of maniaOverrides) lines.push(`${ov.key}: ${ov.value}`);
    lines.push("");
  }
  for (const group of maniaBlockGroups.values()) {
    const entries = reconstructManiaBlock(state, group);
    if (!entries) continue;
    lines.push("[Mania]");
    for (const [key, value] of entries) lines.push(`${key}: ${value}`);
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
