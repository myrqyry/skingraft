import { hexToRgbTuple } from "./ini.js";
import { resolveImportedBytes } from "./mixer.js";

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function canvasToPngBytes(canvas) {
  const dataUrl = canvas.toDataURL("image/png");
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let toBlobStalled = false;

async function canvasToPngBytesAsync(canvas) {
  if (!toBlobStalled && typeof canvas.toBlob === "function") {
    try {
      const blob = await new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          toBlobStalled = true;
          resolve(null);
        }, 250);
        canvas.toBlob((b) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(b);
        }, "image/png");
      });
      if (blob) return new Uint8Array(await blob.arrayBuffer());
    } catch {
      toBlobStalled = true;
    }
  }
  return canvasToPngBytes(canvas);
}

function downsampleHalf(srcCanvas) {
  const w = Math.max(1, Math.round(srcCanvas.width / 2));
  const h = Math.max(1, Math.round(srcCanvas.height / 2));
  const [c, ctx] = makeCanvas(w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(srcCanvas, 0, 0, w, h);
  return c;
}

async function imageBytesToCanvas(bytes) {
  try {
    const bmp = await createImageBitmap(new Blob([bytes]));
    const [c, ctx] = makeCanvas(bmp.width, bmp.height);
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    return c;
  } catch { return null; }
}

function drawCircleBase(ctx, size, state, tintRgb = [255, 255, 255]) {
  const cx = size / 2;
  const r = (state.circle.diameter2x / 2) * (size / 256) - state.circle.borderWidth * (size / 256);
  const [tr, tg, tb] = tintRgb;

  if (state.circle.glowOpacity > 0) {
    const g = ctx.createRadialGradient(cx, cx, r * 0.7, cx, cx, r + 22);
    g.addColorStop(0, `rgba(${tr},${tg},${tb},${state.circle.glowOpacity})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cx, r + 22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(cx, cx, Math.max(4, r), 0, Math.PI * 2);
  if (state.circle.fillGradient === "radial") {
    const grad = ctx.createRadialGradient(cx, cx, r * 0.1, cx, cx, r);
    grad.addColorStop(0, `rgba(${tr},${tg},${tb},${state.circle.fillOpacity * 0.72})`);
    grad.addColorStop(1, `rgba(${tr},${tg},${tb},${state.circle.fillOpacity})`);
    ctx.fillStyle = grad;
  } else if (state.circle.fillGradient === "linear") {
    const grad = ctx.createLinearGradient(cx, cx - r, cx, cx + r);
    grad.addColorStop(0, `rgba(${tr},${tg},${tb},${state.circle.fillOpacity})`);
    grad.addColorStop(1, `rgba(${Math.round(tr * 0.65)},${Math.round(tg * 0.65)},${Math.round(tb * 0.65)},${state.circle.fillOpacity})`);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = `rgba(${tr},${tg},${tb},${state.circle.fillOpacity})`;
  }
  ctx.fill();

  if (state.circle.innerRing) {
    ctx.strokeStyle = `rgba(255,255,255,0.28)`;
    ctx.lineWidth = 3 * (size / 256);
    ctx.beginPath();
    ctx.arc(cx, cx, Math.max(2, r * (state.circle.innerRingSize / 100)), 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawCircleOverlay(ctx, size, state) {
  const cx = size / 2;
  const bw = state.circle.borderWidth * (size / 256);
  const r = (state.circle.diameter2x / 2) * (size / 256) - bw / 2;

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = bw;
  ctx.beginPath();
  ctx.arc(cx, cx, Math.max(4, r), 0, Math.PI * 2);
  ctx.stroke();

  if (state.circle.bevelStyle !== "none") {
    ctx.strokeStyle = state.circle.bevelStyle === "crisp" ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.25)";
    ctx.lineWidth = Math.max(2, bw * 0.25);
    ctx.beginPath();
    ctx.arc(cx, cx, Math.max(4, r - bw * 0.4), 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawDigitGlyph(ctx, w, h, ch, sizePx, weight, family, outline, shadow) {
  ctx.save();
  ctx.font = `${weight} ${sizePx}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (shadow > 0) {
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = shadow;
    ctx.shadowOffsetY = Math.round(shadow * 0.35);
  }
  if (outline > 0) {
    ctx.lineWidth = outline;
    ctx.strokeStyle = "rgba(10,12,18,0.9)";
    ctx.lineJoin = "round";
    ctx.strokeText(ch, w / 2, h / 2 + 2);
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillText(ch, w / 2, h / 2 + 2);
  ctx.restore();
}

const ALL_SPRITE_GROUPS = ["circles", "fonts", "cursor", "hud", "judgements", "modes"];

function computeFontFamily(state) {
  return state.fonts.customFontName ? `"${state.fonts.customFontName}", ${state.fonts.family}` : state.fonts.family;
}

function computeModesKey(state) {
  const m = state.modes || {};
  const t = m.taiko || {};
  const c = m.catch || {};
  const mn = m.mania || {};
  return JSON.stringify([
    Boolean(t.enabled ?? m.includeTaiko),
    t.donColor || "",
    t.katColor || "",
    t.rimColor || "",
    Number(t.rimWidth ?? 16),
    Number(t.glowStrength ?? 0.45),
    Number(t.noteScale ?? 1.0),
    Number(t.bigNoteScale ?? 1.25),
    t.drumInnerColor || "",
    t.drumOuterColor || "",
    t.railColor || "",
    Boolean(c.enabled ?? m.includeCatch),
    c.appleColor || "",
    c.pearColor || "",
    c.grapesColor || "",
    c.orangeColor || "",
    c.dropColor || "",
    Number(c.rimWidth ?? 16),
    Number(c.glowStrength ?? 0.35),
    c.hyperDashColor || "",
    Number(c.hyperDashGlow ?? 0.6),
    c.catcherColor || "",
    Number(c.catcherWidth ?? 248),
    c.railColor || "",
    Boolean(mn.enabled ?? m.includeMania),
    Number(mn.keys ?? m.maniaKeys) === 7 ? 7 : 4,
    mn.style || m.maniaStyle || "bars",
    Number(mn.columnWidth ?? 68),
    Number(mn.hitPosition ?? 402),
    Number(mn.noteHeight ?? 44),
    mn.noteColor1 || "",
    mn.noteColor2 || "",
    mn.noteColorS || "",
    mn.keyPressColor || "",
    Number(mn.borderWidth ?? 4),
    Number(mn.glowStrength ?? 0.55),
    mn.stageBorderColor || "",
    mn.judgementLineColor || "",
  ]);
}

export function resolveDirtyGroups(dirtyGroups, state, cache = null) {
  if (dirtyGroups === "all" || !cache || !(cache.groups instanceof Map)) {
    return new Set(ALL_SPRITE_GROUPS);
  }
  const input = typeof dirtyGroups === "string" ? [dirtyGroups] : dirtyGroups;
  const dirty = new Set();
  for (const g of input || []) {
    if (g === "all") return new Set(ALL_SPRITE_GROUPS);
    if (ALL_SPRITE_GROUPS.includes(g)) dirty.add(g);
  }

  const fontFamily = computeFontFamily(state);
  const modesKey = computeModesKey(state);
  if (cache.lastFadeMode !== state.circle.fadeMode) {
    dirty.add("circles");
    dirty.add("fonts");
    dirty.add("modes");
  }
  if (cache.lastModesKey !== modesKey) {
    dirty.add("modes");
  }
  if (cache.lastFontFamily !== fontFamily) {
    dirty.add("fonts");
    dirty.add("hud");
    dirty.add("judgements");
  }
  if (dirty.has("circles")) {
    dirty.add("modes");
    if (state.circle.fadeMode !== "standard") dirty.add("fonts");
  }
  if (dirty.has("hud")) {
    dirty.add("judgements");
    dirty.add("modes");
  }
  return dirty;
}

export async function generateSpriteCanvases(state, { dirtyGroups = "all", cache = null } = {}) {
  const isInstafade = state.circle.fadeMode === "instafade";
  const isTriple = state.circle.fadeMode === "triplestack";
  const fontFamily = computeFontFamily(state);
  const modesKey = computeModesKey(state);
  const dirty = resolveDirtyGroups(dirtyGroups, state, cache);
  const groups = cache?.groups instanceof Map ? cache.groups : new Map();

  // 1. circles: Hitcircle + Overlay + Approach + blank sliderendcircle
  if (dirty.has("circles") || !groups.has("circles")) {
    const g = new Map();
    const [hc, hcCtx] = makeCanvas(256, 256);
    const [hco, hcoCtx] = makeCanvas(256, 256);
    if (!isInstafade) {
      drawCircleBase(hcCtx, 256, state, [255, 255, 255]);
      drawCircleOverlay(hcoCtx, 256, state);
    }
    g.set("hitcircle", hc);
    g.set("hitcircleoverlay", hco);

    const [ac, acCtx] = makeCanvas(256, 256);
    acCtx.strokeStyle = "#ffffff";
    acCtx.lineWidth = state.circle.approachWidth;
    acCtx.beginPath();
    acCtx.arc(128, 128, 118, 0, Math.PI * 2);
    acCtx.stroke();
    g.set("approachcircle", ac);

    // Blank sliderendcircle (standard competitive skin convention)
    const [blankEnd] = makeCanvas(2, 2);
    g.set("sliderendcircle", blankEnd);
    g.set("sliderendcircleoverlay", blankEnd);
    groups.set("circles", g);
  }

  // 2. fonts: Default numbers (with Instafade / Triple-Stack baking) + Score / Combo / Lazer PP
  if (dirty.has("fonts") || !groups.has("fonts")) {
    const g = new Map();
    const bakeSize = (isInstafade || isTriple) ? Math.round(state.circle.diameter2x * 1.25) : 128;
    const comboRgb = hexToRgbTuple(state.colors.combos[0], state.colors);

    for (let d = 0; d <= 9; d++) {
      const w = (isInstafade || isTriple) ? bakeSize : 96;
      const h = (isInstafade || isTriple) ? bakeSize : 128;
      const [dc, dCtx] = makeCanvas(w, h);

      if ((isInstafade || isTriple) && d === 0) {
        // Blank default-0 with identical dimensions prevents double-circle artifacts
        g.set(`default-${d}`, dc);
        continue;
      }

      if (isInstafade || isTriple) {
        const scaled = { ...state, circle: { ...state.circle, diameter2x: Math.round(state.circle.diameter2x * (256 / 236)) } };
        drawCircleBase(dCtx, w, scaled, comboRgb);
        if (!state.circle.overlayAboveNumber) drawCircleOverlay(dCtx, w, scaled);
      }

      if (state.fonts.defaultStyle === "dots") {
        dCtx.fillStyle = "#ffffff";
        dCtx.beginPath();
        dCtx.arc(w / 2, h / 2, 11, 0, Math.PI * 2);
        dCtx.fill();
      } else if (state.fonts.defaultStyle === "numbers") {
        drawDigitGlyph(dCtx, w, h, String(d), state.fonts.defaultSize, state.fonts.defaultWeight, fontFamily, state.fonts.defaultOutline, state.fonts.defaultShadow);
      }

      if ((isInstafade || isTriple) && state.circle.overlayAboveNumber) {
        const scaled = { ...state, circle: { ...state.circle, diameter2x: Math.round(state.circle.diameter2x * (256 / 236)) } };
        drawCircleOverlay(dCtx, w, scaled);
      }

      g.set(`default-${d}`, dc);
    }

    const scoreChars = [
      ["0", "0"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"],
      ["5", "5"], ["6", "6"], ["7", "7"], ["8", "8"], ["9", "9"],
      ["dot", "."], ["comma", ","], ["percent", "%"], ["x", "x"],
    ];
    for (const [key, ch] of scoreChars) {
      const [sc, sCtx] = makeCanvas(64, 88);
      drawDigitGlyph(sCtx, 64, 88, ch, state.fonts.scoreSize, 700, fontFamily, 4, 4);
      g.set(`score-${key}`, sc);
    }
    if (state.meta.includeLazerSprites) {
      const [pp, ppCtx] = makeCanvas(96, 88);
      drawDigitGlyph(ppCtx, 96, 88, "pp", Math.round(state.fonts.scoreSize * 0.72), 700, fontFamily, 4, 4);
      g.set("score-pp", pp);
    }
    groups.set("fonts", g);
  }

  // 3. cursor: Cursor, trail, cursormiddle, followpoints
  if (dirty.has("cursor") || !groups.has("cursor")) {
    const g = new Map();
    const cs = state.cursor.size2x;
    const [cur, curCtx] = makeCanvas(cs, cs);
    const cc = cs / 2;
    const glow = curCtx.createRadialGradient(cc, cc, state.cursor.coreRadius * 0.5, cc, cc, cc - 4);
    glow.addColorStop(0, state.cursor.color);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    curCtx.fillStyle = glow;
    curCtx.beginPath();
    curCtx.arc(cc, cc, cc - 4, 0, Math.PI * 2);
    curCtx.fill();

    curCtx.strokeStyle = state.cursor.color;
    curCtx.lineWidth = state.cursor.ringWidth;
    curCtx.beginPath();
    curCtx.arc(cc, cc, cc * 0.52, 0, Math.PI * 2);
    curCtx.stroke();

    curCtx.fillStyle = state.cursor.coreColor;
    curCtx.beginPath();
    curCtx.arc(cc, cc, state.cursor.coreRadius, 0, Math.PI * 2);
    curCtx.fill();
    g.set("cursor", cur);

    const ts = state.cursor.trailSize2x;
    const [tr, trCtx] = makeCanvas(ts, ts);
    const tg = trCtx.createRadialGradient(ts / 2, ts / 2, 1, ts / 2, ts / 2, ts / 2);
    tg.addColorStop(0, state.cursor.color);
    tg.addColorStop(1, "rgba(0,0,0,0)");
    trCtx.fillStyle = tg;
    trCtx.beginPath();
    trCtx.arc(ts / 2, ts / 2, ts / 2, 0, Math.PI * 2);
    trCtx.fill();
    g.set("cursortrail", tr);

    if (state.cursor.trailMode === "long_additive") {
      const [cm, cmCtx] = makeCanvas(cs, cs);
      cmCtx.fillStyle = state.cursor.coreColor;
      cmCtx.beginPath();
      cmCtx.arc(cc, cc, Math.max(4, state.cursor.coreRadius * 0.55), 0, Math.PI * 2);
      cmCtx.fill();
      g.set("cursormiddle", cm);
    }

    for (let i = 0; i < state.cursor.followpointFrames; i++) {
      const [fp, fpCtx] = makeCanvas(160, 24);
      const alpha = 0.25 + 0.65 * Math.sin((i / Math.max(1, state.cursor.followpointFrames - 1)) * Math.PI);
      const fg = fpCtx.createLinearGradient(0, 12, 160, 12);
      fg.addColorStop(0, "rgba(255,255,255,0)");
      fg.addColorStop(0.5, state.cursor.followpointColor);
      fg.addColorStop(1, "rgba(255,255,255,0)");
      fpCtx.globalAlpha = alpha;
      fpCtx.fillStyle = fg;
      fpCtx.fillRect(10, 9, 140, 6);
      g.set(`followpoint-${i}`, fp);
    }
    groups.set("cursor", g);
  }

  // 4. hud: Slider elements + Healthbar (scorebar-bg + scorebar-colour + scorebar-marker)
  if (dirty.has("hud") || !groups.has("hud")) {
    const g = new Map();
    const [sb, sbCtx] = makeCanvas(128, 128);
    sbCtx.strokeStyle = "#ffffff";
    sbCtx.lineWidth = 8;
    sbCtx.beginPath();
    sbCtx.arc(64, 64, 52, 0, Math.PI * 2);
    sbCtx.stroke();
    g.set("sliderb0", sb);

    const [sfc, sfcCtx] = makeCanvas(256, 256);
    sfcCtx.strokeStyle = `rgba(255,255,255,${state.hud.sliderFollowOpacity})`;
    sfcCtx.lineWidth = 6;
    sfcCtx.beginPath();
    sfcCtx.arc(128, 128, 118, 0, Math.PI * 2);
    sfcCtx.stroke();
    g.set("sliderfollowcircle", sfc);

    const [ssp, sspCtx] = makeCanvas(32, 32);
    sspCtx.fillStyle = "#ffffff";
    sspCtx.beginPath();
    sspCtx.arc(16, 16, 6, 0, Math.PI * 2);
    sspCtx.fill();
    g.set("sliderscorepoint", ssp);

    const [ra, raCtx] = makeCanvas(256, 256);
    raCtx.strokeStyle = "#ffffff";
    raCtx.lineWidth = 14;
    raCtx.lineCap = "round";
    raCtx.lineJoin = "round";
    raCtx.beginPath();
    raCtx.moveTo(110, 88);
    raCtx.lineTo(154, 128);
    raCtx.lineTo(110, 168);
    raCtx.stroke();
    g.set("reversearrow", ra);

    const bgW = state.hud.widescreenFrame ? 2732 : 840;
    const bgH = state.hud.widescreenFrame ? 1536 : 120;
    const [hbg, hbgCtx] = makeCanvas(bgW, bgH);
    hbgCtx.fillStyle = state.hud.bgColor;
    hbgCtx.beginPath();
    hbgCtx.roundRect(12, 12, 760, 56, 14);
    hbgCtx.fill();
    hbgCtx.strokeStyle = state.hud.accent;
    hbgCtx.lineWidth = 4;
    hbgCtx.stroke();
    hbgCtx.fillStyle = "#ffffff";
    hbgCtx.font = `700 22px ${fontFamily}`;
    hbgCtx.fillText(state.hud.username || "Player", 28, 96);
    if (state.hud.widescreenFrame) {
      hbgCtx.strokeStyle = "rgba(255,255,255,0.16)";
      hbgCtx.lineWidth = 4;
      hbgCtx.strokeRect(340, 150, 2052, 1236);
    }
    g.set("scorebar-bg", hbg);

    const [hcol, hcolCtx] = makeCanvas(736, 36);
    const hgrad = hcolCtx.createLinearGradient(0, 0, 736, 0);
    hgrad.addColorStop(0, state.hud.accent);
    hgrad.addColorStop(1, "#58c4ff");
    hcolCtx.fillStyle = hgrad;
    hcolCtx.beginPath();
    hcolCtx.roundRect(0, 0, 736, 36, 10);
    hcolCtx.fill();
    g.set("scorebar-colour", hcol);

    const [hmk, hmkCtx] = makeCanvas(40, 40);
    hmkCtx.fillStyle = "#ffffff";
    hmkCtx.beginPath();
    hmkCtx.arc(20, 20, 10, 0, Math.PI * 2);
    hmkCtx.fill();
    g.set("scorebar-marker", hmk);
    groups.set("hud", g);
  }

  // 5. judgements: hit300/100/50/0 + osu!lazer sliderendmiss / slidertickmiss
  if (dirty.has("judgements") || !groups.has("judgements")) {
    const g = new Map();
    const judgements = [
      ["hit300", state.hud.judgementStyle === "hidden300" ? "" : "300", "#58c4ff"],
      ["hit100", "100", "#56e39f"],
      ["hit50", "50", "#ffce6b"],
      ["hit0", "X", "#ff5268"],
    ];
    for (const [name, label, color] of judgements) {
      const [jc, jCtx] = makeCanvas(160, 96);
      if (label) {
        jCtx.font = `800 54px ${fontFamily}`;
        jCtx.textAlign = "center";
        jCtx.textBaseline = "middle";
        jCtx.fillStyle = color;
        jCtx.fillText(label, 80, 48);
      }
      g.set(name, jc);
    }

    if (state.meta.includeLazerSprites) {
      for (const [name, sym] of [["sliderendmiss", "·"], ["slidertickmiss", "×"]]) {
        const [lc, lCtx] = makeCanvas(64, 64);
        lCtx.font = `800 42px ${fontFamily}`;
        lCtx.textAlign = "center";
        lCtx.textBaseline = "middle";
        lCtx.fillStyle = "#ff5268";
        lCtx.fillText(sym, 32, 32);
        g.set(name, lc);
      }
    }
    groups.set("judgements", g);
  }

  // 6. modes: Per-mode procedural generators using dedicated settings
  if (dirty.has("modes") || !groups.has("modes")) {
    const g = new Map();
    const canvases = g;
    const modes = state.modes || {};
    const taikoCfg = modes.taiko || {};
    const catchCfg = modes.catch || {};
    const maniaCfg = modes.mania || {};
    const isSnapContrast = state.circle.fadeMode !== "standard";

    const drawModeCircleBase = (ctx, size, tintRgb, { scale = 1.0, borderWidth = 16, glowOpacity = 0.35, fillOpacity = state.circle.fillOpacity } = {}) => {
      const cx = size / 2;
      const effDiam = Math.min(254, Math.max(80, state.circle.diameter2x * scale));
      const bw = borderWidth * (size / 256);
      const r = Math.max(4, (effDiam / 2) * (size / 256) - bw);
      const [tr, tg, tb] = tintRgb;

      if (glowOpacity > 0) {
        const glowR = r + 24 * (size / 256);
        const grad = ctx.createRadialGradient(cx, cx, r * 0.65, cx, cx, glowR);
        grad.addColorStop(0, `rgba(${tr},${tg},${tb},${Math.min(1, glowOpacity)})`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cx, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(cx, cx, r, 0, Math.PI * 2);
      if (state.circle.fillGradient === "radial") {
        const grad = ctx.createRadialGradient(cx, cx, r * 0.1, cx, cx, r);
        grad.addColorStop(0, `rgba(${tr},${tg},${tb},${fillOpacity * 0.72})`);
        grad.addColorStop(1, `rgba(${tr},${tg},${tb},${fillOpacity})`);
        ctx.fillStyle = grad;
      } else if (state.circle.fillGradient === "linear") {
        const grad = ctx.createLinearGradient(cx, cx - r, cx, cx + r);
        grad.addColorStop(0, `rgba(${tr},${tg},${tb},${fillOpacity})`);
        grad.addColorStop(1, `rgba(${Math.round(tr * 0.65)},${Math.round(tg * 0.65)},${Math.round(tb * 0.65)},${fillOpacity})`);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = `rgba(${tr},${tg},${tb},${fillOpacity})`;
      }
      ctx.fill();

      if (state.circle.innerRing) {
        ctx.strokeStyle = "rgba(255,255,255,0.28)";
        ctx.lineWidth = 3 * (size / 256);
        ctx.beginPath();
        ctx.arc(cx, cx, Math.max(2, r * (state.circle.innerRingSize / 100)), 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const drawModeCircleOverlay = (ctx, size, { scale = 1.0, borderWidth = 16, rimColor = "#ffffff" } = {}) => {
      const cx = size / 2;
      const effDiam = Math.min(254, Math.max(80, state.circle.diameter2x * scale));
      const bw = Math.max(1, borderWidth * (size / 256));
      const r = Math.max(4, (effDiam / 2) * (size / 256) - bw / 2);

      ctx.strokeStyle = rimColor;
      ctx.lineWidth = bw;
      ctx.beginPath();
      ctx.arc(cx, cx, r, 0, Math.PI * 2);
      ctx.stroke();

      if (state.circle.bevelStyle !== "none") {
        ctx.strokeStyle = state.circle.bevelStyle === "crisp" ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.25)";
        ctx.lineWidth = Math.max(2, bw * 0.25);
        ctx.beginPath();
        ctx.arc(cx, cx, Math.max(4, r - bw * 0.4), 0, Math.PI * 2);
        ctx.stroke();
      }

      if (isSnapContrast) {
        const snapBw = Math.max(4, Math.round(bw * 0.45));
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.lineWidth = snapBw;
        ctx.beginPath();
        ctx.arc(cx, cx, Math.max(4, r + bw * 0.35), 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    // 8a. osu!taiko
    const taikoEnabled = taikoCfg.enabled !== undefined ? Boolean(taikoCfg.enabled) : Boolean(modes.includeTaiko);
    if (taikoEnabled) {
      const donRgb = hexToRgbTuple(taikoCfg.donColor || modes.taikoDon || "#ff66aa", state.colors);
      const drumInnerRgb = hexToRgbTuple(taikoCfg.drumInnerColor || taikoCfg.donColor || "#ff66aa", state.colors);
      const drumOuterRgb = hexToRgbTuple(taikoCfg.drumOuterColor || taikoCfg.katColor || "#58c4ff", state.colors);
      const rimColor = taikoCfg.rimColor || "#ffffff";
      const rimWidth = Number(taikoCfg.rimWidth ?? 16);
      const glowStrength = Number(taikoCfg.glowStrength ?? 0.45);
      const noteScale = Number(taikoCfg.noteScale ?? 1.0);
      const bigNoteScale = Number(taikoCfg.bigNoteScale ?? 1.25);
      const railColor = taikoCfg.railColor || "#ff66aa";

      const [thc, thcCtx] = makeCanvas(256, 256);
      drawModeCircleBase(thcCtx, 256, [255, 255, 255], { scale: noteScale, borderWidth: rimWidth, glowOpacity: glowStrength });
      canvases.set("taikohitcircle", thc);

      const [thco, thcoCtx] = makeCanvas(256, 256);
      drawModeCircleOverlay(thcoCtx, 256, { scale: noteScale, borderWidth: rimWidth, rimColor });
      canvases.set("taikohitcircleoverlay", thco);

      const [tbc, tbcCtx] = makeCanvas(320, 320);
      drawModeCircleBase(tbcCtx, 320, [255, 255, 255], { scale: bigNoteScale * 0.85, borderWidth: rimWidth, glowOpacity: glowStrength });
      canvases.set("taikobigcircle", tbc);

      const [tbco, tbcoCtx] = makeCanvas(320, 320);
      drawModeCircleOverlay(tbcoCtx, 320, { scale: bigNoteScale * 0.85, borderWidth: rimWidth, rimColor });
      canvases.set("taikobigcircleoverlay", tbco);

      const [tdi, tdiCtx] = makeCanvas(220, 220);
      drawModeCircleBase(tdiCtx, 220, drumInnerRgb, { scale: 1.0, borderWidth: Math.max(4, rimWidth * 0.7), glowOpacity: glowStrength });
      tdiCtx.strokeStyle = rimColor;
      tdiCtx.globalAlpha = 0.65;
      tdiCtx.lineWidth = Math.max(2, rimWidth * 0.3);
      tdiCtx.beginPath();
      tdiCtx.arc(110, 110, 62, 0, Math.PI * 2);
      tdiCtx.stroke();
      tdiCtx.globalAlpha = 1;
      canvases.set("taiko-drum-inner", tdi);

      const [tdo, tdoCtx] = makeCanvas(220, 220);
      drawModeCircleBase(tdoCtx, 220, drumOuterRgb, { scale: 1.0, borderWidth: rimWidth, glowOpacity: glowStrength });
      drawModeCircleOverlay(tdoCtx, 220, { scale: 1.0, borderWidth: rimWidth, rimColor });
      canvases.set("taiko-drum-outer", tdo);

      const [tbl, tblCtx] = makeCanvas(240, 240);
      tblCtx.fillStyle = state.hud.bgColor || "#141824";
      tblCtx.fillRect(0, 0, 240, 240);
      tblCtx.fillStyle = railColor;
      tblCtx.fillRect(0, 0, 240, 8);
      tblCtx.fillRect(0, 232, 240, 8);
      tblCtx.strokeStyle = "rgba(255,255,255,0.18)";
      tblCtx.lineWidth = 4;
      tblCtx.beginPath();
      tblCtx.arc(160, 120, 72, 0, Math.PI * 2);
      tblCtx.stroke();
      canvases.set("taiko-bar-left", tbl);

      const [tbr, tbrCtx] = makeCanvas(128, 240);
      tbrCtx.fillStyle = "rgba(10,13,22,0.88)";
      tbrCtx.fillRect(0, 0, 128, 240);
      tbrCtx.fillStyle = railColor;
      tbrCtx.globalAlpha = 0.65;
      tbrCtx.fillRect(0, 0, 128, 5);
      tbrCtx.fillRect(0, 235, 128, 5);
      tbrCtx.globalAlpha = 1;
      canvases.set("taiko-bar-right", tbr);

      const [tgw, tgwCtx] = makeCanvas(256, 256);
      const tgg = tgwCtx.createRadialGradient(128, 128, 20, 128, 128, 124);
      tgg.addColorStop(0, `rgba(${donRgb[0]},${donRgb[1]},${donRgb[2]},${Math.min(1, glowStrength)})`);
      tgg.addColorStop(1, "rgba(0,0,0,0)");
      tgwCtx.fillStyle = tgg;
      tgwCtx.fillRect(0, 0, 256, 256);
      canvases.set("taiko-glow", tgw);
    }

    // 8b. osu!catch
    const catchEnabled = catchCfg.enabled !== undefined ? Boolean(catchCfg.enabled) : Boolean(modes.includeCatch);
    if (catchEnabled) {
      const cRimWidth = Number(catchCfg.rimWidth ?? 16);
      const cGlow = Number(catchCfg.glowStrength ?? 0.35);
      const cHyperColor = catchCfg.hyperDashColor || modes.catchHyperDash || "#ff4466";
      const cHyperGlow = Number(catchCfg.hyperDashGlow ?? 0.6);
      const cCatcherColor = catchCfg.catcherColor || "#58c4ff";
      const cCatcherWidth = Math.max(140, Math.min(300, Number(catchCfg.catcherWidth ?? 248)));

      const drawFruit = (name, hex, stemHex) => {
        const rgb = hexToRgbTuple(hex, state.colors);
        const [fc, fCtx] = makeCanvas(256, 256);
        drawModeCircleBase(fCtx, 256, rgb, { scale: 1.0, borderWidth: cRimWidth, glowOpacity: cGlow });
        drawModeCircleOverlay(fCtx, 256, { scale: 1.0, borderWidth: cRimWidth, rimColor: "#ffffff" });
        fCtx.save();
        fCtx.fillStyle = stemHex;
        fCtx.beginPath();
        fCtx.ellipse(144, 40, 22, 10, -0.45, 0, Math.PI * 2);
        fCtx.fill();
        fCtx.restore();
        canvases.set(name, fc);
      };
      drawFruit("fruit-apple", catchCfg.appleColor || "#ff66aa", "#8ae9b4");
      drawFruit("fruit-pear", catchCfg.pearColor || "#8ae9b4", "#56e39f");
      drawFruit("fruit-grapes", catchCfg.grapesColor || "#a78bfa", "#c4b5fd");
      drawFruit("fruit-orange", catchCfg.orangeColor || "#ffce6b", "#8ae9b4");

      const dropRgb = hexToRgbTuple(catchCfg.dropColor || "#58c4ff", state.colors);
      const [dr, drCtx] = makeCanvas(128, 128);
      drawModeCircleBase(drCtx, 128, dropRgb, { scale: 1.0, borderWidth: cRimWidth, glowOpacity: cGlow });
      drawModeCircleOverlay(drCtx, 128, { scale: 1.0, borderWidth: cRimWidth, rimColor: "#ffffff" });
      canvases.set("fruit-drop", dr);

      const drawCatcher = (name, accentHex, glowAlpha) => {
        const [cc, cCtx] = makeCanvas(320, 320);
        const rgb = hexToRgbTuple(accentHex, state.colors);
        if (glowAlpha > 0) {
          const g = cCtx.createRadialGradient(160, 120, 24, 160, 120, 140);
          g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, glowAlpha)})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          cCtx.fillStyle = g;
          cCtx.fillRect(0, 0, 320, 320);
        }

        const plateX = Math.round((320 - cCatcherWidth) / 2);
        cCtx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        cCtx.beginPath();
        cCtx.roundRect(plateX, 92, cCatcherWidth, 28, 14);
        cCtx.fill();
        cCtx.strokeStyle = "#ffffff";
        cCtx.lineWidth = Math.max(2, Math.min(12, Math.round(cRimWidth * 0.35)));
        cCtx.stroke();

        cCtx.fillStyle = "rgba(255,255,255,0.88)";
        cCtx.beginPath();
        cCtx.arc(160, 166, 34, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.beginPath();
        cCtx.roundRect(120, 206, 80, 92, 26);
        cCtx.fill();
        canvases.set(name, cc);
      };
      drawCatcher("fruit-catcher-idle", cCatcherColor, cGlow);
      drawCatcher("fruit-catcher-kiai", cHyperColor, cHyperGlow);
      drawCatcher("fruit-catcher-fail", "#ff5268", Math.max(0.25, cGlow));
    }

    // 8c. osu!mania
    const maniaEnabled = maniaCfg.enabled !== undefined ? Boolean(maniaCfg.enabled) : Boolean(modes.includeMania);
    if (maniaEnabled) {
      const mStyle = maniaCfg.style || modes.maniaStyle || "bars";
      const is7K = Number(maniaCfg.keys ?? modes.maniaKeys) === 7;
      const noteH = Math.max(24, Math.min(84, Math.round(Number(maniaCfg.noteHeight ?? 44))));
      const mBorder = Math.max(1, Math.min(14, Number(maniaCfg.borderWidth ?? 4)));
      const mGlow = Math.max(0, Math.min(1, Number(maniaCfg.glowStrength ?? 0.55)));
      const c1 = hexToRgbTuple(maniaCfg.noteColor1 || "#58c4ff", state.colors);
      const c2 = hexToRgbTuple(maniaCfg.noteColor2 || "#ff66aa", state.colors);
      const cS = hexToRgbTuple(maniaCfg.noteColorS || "#ffce6b", state.colors);
      const pressRgb = hexToRgbTuple(maniaCfg.keyPressColor || "#ffffff", state.colors);
      const stageBorderColor = maniaCfg.stageBorderColor || "#ff66aa";

      const drawManiaNote = (name, rgb) => {
        if (mStyle === "circles") {
          const [mc, mCtx] = makeCanvas(128, 128);
          const scale = Math.max(0.7, Math.min(1.15, noteH / 44));
          drawModeCircleBase(mCtx, 128, rgb, { scale, borderWidth: mBorder * 3, glowOpacity: mGlow });
          drawModeCircleOverlay(mCtx, 128, { scale, borderWidth: mBorder * 3, rimColor: "#ffffff" });
          canvases.set(name, mc);
          return;
        }
        if (mStyle === "arrows") {
          const [mc, mCtx] = makeCanvas(128, 128);
          const scaleY = Math.max(0.7, Math.min(1.2, noteH / 44));
          const topY = Math.max(8, 64 - 46 * scaleY);
          const midY = 64;
          const botY = Math.min(120, 64 + 46 * scaleY);
          if (mGlow > 0) {
            const g = mCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
            g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${mGlow * 0.7})`);
            g.addColorStop(1, "rgba(0,0,0,0)");
            mCtx.fillStyle = g;
            mCtx.fillRect(0, 0, 128, 128);
          }
          const grad = mCtx.createLinearGradient(0, topY, 0, botY);
          grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.max(0.75, state.circle.fillOpacity)})`);
          grad.addColorStop(1, `rgba(${Math.round(rgb[0] * 0.65)},${Math.round(rgb[1] * 0.65)},${Math.round(rgb[2] * 0.65)},1)`);
          mCtx.fillStyle = grad;
          mCtx.beginPath();
          mCtx.moveTo(64, topY);
          mCtx.lineTo(112, midY);
          mCtx.lineTo(86, midY);
          mCtx.lineTo(86, botY);
          mCtx.lineTo(42, botY);
          mCtx.lineTo(42, midY);
          mCtx.lineTo(16, midY);
          mCtx.closePath();
          mCtx.fill();
          mCtx.strokeStyle = isSnapContrast ? "rgba(255,255,255,0.98)" : "#ffffff";
          mCtx.lineWidth = mBorder;
          mCtx.lineJoin = "round";
          mCtx.stroke();
          canvases.set(name, mc);
          return;
        }
        // bars
        const canvasH = noteH + 8;
        const [mc, mCtx] = makeCanvas(128, canvasH);
        const grad = mCtx.createLinearGradient(0, 4, 0, canvasH - 4);
        grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},1)`);
        grad.addColorStop(1, `rgba(${Math.round(rgb[0] * 0.62)},${Math.round(rgb[1] * 0.62)},${Math.round(rgb[2] * 0.62)},1)`);
        mCtx.fillStyle = grad;
        mCtx.beginPath();
        mCtx.roundRect(4, 4, 120, noteH, 10);
        mCtx.fill();
        mCtx.strokeStyle = isSnapContrast ? "rgba(255,255,255,0.98)" : "rgba(255,255,255,0.88)";
        mCtx.lineWidth = mBorder;
        mCtx.stroke();
        canvases.set(name, mc);
      };

      drawManiaNote("mania-note1", c1);
      drawManiaNote("mania-note2", c2);
      if (is7K) drawManiaNote("mania-noteS", cS);

      const drawHoldBody = (name, rgb) => {
        const [hc, hCtx] = makeCanvas(128, 64);
        const grad = hCtx.createLinearGradient(0, 0, 128, 0);
        grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.15 + mGlow * 0.2})`);
        grad.addColorStop(0.5, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, 0.5 + mGlow * 0.4)})`);
        grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.15 + mGlow * 0.2})`);
        hCtx.fillStyle = grad;
        hCtx.fillRect(14, 0, 100, 64);
        canvases.set(name, hc);
      };
      drawHoldBody("mania-note1L", c1);
      drawHoldBody("mania-note2L", c2);
      if (is7K) drawHoldBody("mania-noteSL", cS);

      const drawManiaKey = (name, rgb, pressed) => {
        const [kc, kCtx] = makeCanvas(128, 200);
        kCtx.fillStyle = pressed
          ? `rgba(${pressRgb[0]},${pressRgb[1]},${pressRgb[2]},${0.35 + mGlow * 0.45})`
          : "rgba(18,22,36,0.9)";
        kCtx.beginPath();
        kCtx.roundRect(6, 12, 116, 180, 12);
        kCtx.fill();
        kCtx.strokeStyle = pressed
          ? `rgb(${pressRgb[0]},${pressRgb[1]},${pressRgb[2]})`
          : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.75)`;
        kCtx.lineWidth = pressed ? Math.max(3, mBorder + 2) : Math.max(2, mBorder * 0.75);
        kCtx.stroke();
        if (pressed) {
          const g = kCtx.createLinearGradient(0, 20, 0, 190);
          g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, 0.4 + mGlow * 0.5)})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          kCtx.fillStyle = g;
          kCtx.fillRect(10, 16, 108, 172);
        }
        canvases.set(name, kc);
      };
      drawManiaKey("mania-key1", c1, false);
      drawManiaKey("mania-key1D", c1, true);
      drawManiaKey("mania-key2", c2, false);
      drawManiaKey("mania-key2D", c2, true);
      if (is7K) {
        drawManiaKey("mania-keyS", cS, false);
        drawManiaKey("mania-keySD", cS, true);
      }

      const [msl, mslCtx] = makeCanvas(40, 128);
      mslCtx.fillStyle = state.hud.bgColor || "#141824";
      mslCtx.fillRect(0, 0, 40, 128);
      mslCtx.fillStyle = stageBorderColor;
      mslCtx.fillRect(34, 0, 6, 128);
      canvases.set("mania-stage-left", msl);

      const [msr, msrCtx] = makeCanvas(40, 128);
      msrCtx.fillStyle = state.hud.bgColor || "#141824";
      msrCtx.fillRect(0, 0, 40, 128);
      msrCtx.fillStyle = stageBorderColor;
      msrCtx.fillRect(0, 0, 6, 128);
      canvases.set("mania-stage-right", msr);
    }
    groups.set("modes", g);
  }

  // Merge procedural groups in deterministic order, then apply imported image overrides for preview/sheet
  const canvases = new Map();
  for (const groupName of ALL_SPRITE_GROUPS) {
    const groupMap = groups.get(groupName);
    if (!groupMap) continue;
    for (const [base, canvas2x] of groupMap.entries()) {
      canvases.set(base, canvas2x);
    }
  }

  for (const base of [...canvases.keys()]) {
    const srcBytes = resolveImportedBytes(state, `${base}@2x.png`) ?? resolveImportedBytes(state, `${base}.png`);
    if (!srcBytes) continue;
    const decoded = await imageBytesToCanvas(srcBytes);
    if (decoded) canvases.set(base, decoded);
  }

  const nextCache = {
    groups,
    lastFadeMode: state.circle.fadeMode,
    lastFontFamily: fontFamily,
    lastModesKey: modesKey,
    rebuiltGroups: [...dirty],
  };
  return { canvases, cache: nextCache };
}

// Convert canvas map to PNG byte map (@2x + optional SD 1x), honoring imported overrides.
// ABI Linker rule: when an imported skin provides @2x but not 1x, derive the
// 1x by downsampling the imported @2x canvas, not the procedural 2x.
export async function encodeSpritesToPngFiles(canvases, state) {
  const files = new Map();
  for (const [base, canvas2x] of canvases.entries()) {
    const name2x = `${base}@2x.png`;
    const name1x = `${base}.png`;
    const imported2x = resolveImportedBytes(state, name2x);
    files.set(name2x, imported2x ?? await canvasToPngBytesAsync(canvas2x));
    if (state.meta.includeSD) {
      const imported1x = resolveImportedBytes(state, name1x);
      if (imported1x) {
        files.set(name1x, imported1x);
      } else if (imported2x) {
        const decoded = await imageBytesToCanvas(imported2x);
        const src = decoded ? downsampleHalf(decoded) : downsampleHalf(canvas2x);
        files.set(name1x, await canvasToPngBytesAsync(src));
      } else {
        files.set(name1x, await canvasToPngBytesAsync(downsampleHalf(canvas2x)));
      }
    }
  }
  return files;
}

export async function generateAllSprites(state) {
  const { canvases } = await generateSpriteCanvases(state, { dirtyGroups: "all" });
  const files = await encodeSpritesToPngFiles(canvases, state);
  return { canvases, files };
}
