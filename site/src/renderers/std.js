import { makeCanvas, drawCircleBase, drawCircleOverlay, drawDigitGlyph, computeFontFamily } from "../theme.js";
import { hexToRgbTuple } from "../ini.js";

export function renderCircles(state, isInstafade) {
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
  return g;
}

export function renderFonts(state, isInstafade, isTriple) {
  const g = new Map();
  const fontFamily = computeFontFamily(state);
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
  return g;
}

export function renderCursor(state) {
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
  return g;
}

export function renderHud(state) {
  const g = new Map();
  const fontFamily = computeFontFamily(state);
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
  return g;
}

export function renderJudgements(state) {
  const g = new Map();
  const fontFamily = computeFontFamily(state);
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
  return g;
}
