import { makeCanvas, drawModeCircleBase, drawModeCircleOverlay } from "../theme.js";
import { hexToRgbTuple } from "../ini.js";

export function renderMania(state) {
  const canvases = new Map();
  const modes = state.modes || {};
  const maniaCfg = modes.mania || {};
  const isSnapContrast = state.circle.fadeMode !== "standard";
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
        drawModeCircleBase(mCtx, 128, state, rgb, { scale, borderWidth: mBorder * 3, glowOpacity: mGlow });
        drawModeCircleOverlay(mCtx, 128, state, { scale, borderWidth: mBorder * 3, rimColor: "#ffffff" });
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
  return canvases;
}
