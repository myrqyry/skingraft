import { makeCanvas, drawModeCircleBase, drawModeCircleOverlay } from "../theme.js";
import { hexToRgbTuple } from "../ini.js";

export function renderCatch(state) {
  const canvases = new Map();
  const modes = state.modes || {};
  const catchCfg = modes.catch || {};
  // 8b. osu!catch
  const catchEnabled = catchCfg.enabled !== undefined ? Boolean(catchCfg.enabled) : Boolean(modes.includeCatch);
  if (catchEnabled) {
    const cRimWidth = Number(catchCfg.rimWidth ?? 16);
    const cGlow = Number(catchCfg.glowStrength ?? 0.35);
    const cHyperColor = catchCfg.hyperDashColor || modes.catchHyperDash || "#ff4466";
    const cHyperGlow = Number(catchCfg.hyperDashGlow ?? 0.6);
    const cCatcherColor = catchCfg.catcherColor || "#58c4ff";

    // Paired fruit base + overlay at 256x256 @2x (128x128 SD)
    // HyperDash outlines render from the fruit base, so keep rims/stems in the overlay.
    const drawFruitPair = (name, hex, stemHex, shape = "circle") => {
      const rgb = hexToRgbTuple(hex, state.colors);
      const [fc, fCtx] = makeCanvas(256, 256);
      const [fo, foCtx] = makeCanvas(256, 256);

      if (shape === "bananas") {
        // Crescent bunch silhouette for bananas base
        fCtx.save();
        if (cGlow > 0) {
          const g = fCtx.createRadialGradient(128, 128, 36, 128, 128, 122);
          g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(0.7, cGlow)})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          fCtx.fillStyle = g;
          fCtx.fillRect(0, 0, 256, 256);
        }
        fCtx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.max(0.78, state.circle.fillOpacity)})`;
        fCtx.beginPath();
        fCtx.arc(136, 122, 86, 0.25 * Math.PI, 1.38 * Math.PI);
        fCtx.quadraticCurveTo(132, 134, 198, 182);
        fCtx.closePath();
        fCtx.fill();
        fCtx.restore();

        foCtx.save();
        foCtx.strokeStyle = "#ffffff";
        foCtx.lineWidth = Math.max(4, cRimWidth * 0.72);
        foCtx.lineJoin = "round";
        foCtx.beginPath();
        foCtx.arc(136, 122, 86, 0.25 * Math.PI, 1.38 * Math.PI);
        foCtx.quadraticCurveTo(132, 134, 198, 182);
        foCtx.closePath();
        foCtx.stroke();
        foCtx.fillStyle = stemHex;
        foCtx.beginPath();
        foCtx.roundRect(72, 46, 20, 26, 6);
        foCtx.fill();
        foCtx.restore();
      } else {
        drawModeCircleBase(fCtx, 256, state, rgb, { scale: 1.0, borderWidth: cRimWidth, glowOpacity: cGlow });
        drawModeCircleOverlay(foCtx, 256, state, { scale: 1.0, borderWidth: cRimWidth, rimColor: "#ffffff" });
        foCtx.save();
        foCtx.fillStyle = stemHex;
        foCtx.beginPath();
        foCtx.ellipse(144, 40, 22, 10, -0.45, 0, Math.PI * 2);
        foCtx.fill();
        foCtx.restore();
      }

      canvases.set(name, fc);
      canvases.set(`${name}-overlay`, fo);
    };

    drawFruitPair("fruit-apple", catchCfg.appleColor || "#ff66aa", "#8ae9b4");
    drawFruitPair("fruit-pear", catchCfg.pearColor || "#8ae9b4", "#56e39f");
    drawFruitPair("fruit-grapes", catchCfg.grapesColor || "#a78bfa", "#c4b5fd");
    drawFruitPair("fruit-orange", catchCfg.orangeColor || "#ffce6b", "#8ae9b4");
    drawFruitPair("fruit-bananas", catchCfg.bananasColor || "#ffe066", "#d9a05b", "bananas");

    const dropRgb = hexToRgbTuple(catchCfg.dropColor || "#58c4ff", state.colors);
    const [dr, drCtx] = makeCanvas(128, 128);
    drawModeCircleBase(drCtx, 128, state, dropRgb, { scale: 1.0, borderWidth: cRimWidth, glowOpacity: cGlow });
    drawModeCircleOverlay(drCtx, 128, state, { scale: 1.0, borderWidth: cRimWidth, rimColor: "#ffffff" });
    canvases.set("fruit-drop", dr);

    const cBodyColor = catchCfg.catcherBodyColor || "#1e263b";
    const cAccentColor = catchCfg.catcherAccentColor || "#ff66aa";
    const cScale = Math.max(0.7, Math.min(1.35, Number(catchCfg.catcherScale ?? 1.0)));

    // Real osu!catch catcher spec: top-anchored, >= 306px SD width (612x260 @2x -> 306x130 SD)
    const drawCatcher = (name, plateHex, auraHex, glowAlpha, pose) => {
      const W = 612;
      const H = 260;
      const [cc, cCtx] = makeCanvas(W, H);
      const plateRgb = hexToRgbTuple(plateHex, state.colors);
      const auraRgb = hexToRgbTuple(auraHex, state.colors);
      const bodyRgb = hexToRgbTuple(cBodyColor, state.colors);
      const accentRgb = hexToRgbTuple(cAccentColor, state.colors);
      const isKiai = pose === "kiai";
      const isFail = pose === "fail";
      const plateOutline = Math.max(3, Math.min(12, Math.round(cRimWidth * 0.42)));

      const plateFill = `rgb(${plateRgb[0]},${plateRgb[1]},${plateRgb[2]})`;
      const auraFill = `rgb(${auraRgb[0]},${auraRgb[1]},${auraRgb[2]})`;
      const bodyFill = `rgb(${bodyRgb[0]},${bodyRgb[1]},${bodyRgb[2]})`;
      const accentFill = `rgb(${accentRgb[0]},${accentRgb[1]},${accentRgb[2]})`;

      // Soft aura behind top-anchored plate
      if (glowAlpha > 0) {
        const g = cCtx.createRadialGradient(W / 2, 42, 40, W / 2, 54, isKiai ? 290 : 230);
        g.addColorStop(0, `rgba(${auraRgb[0]},${auraRgb[1]},${auraRgb[2]},${Math.min(1, isKiai ? glowAlpha * 1.1 : glowAlpha * 0.72)})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        cCtx.fillStyle = g;
        cCtx.fillRect(0, 0, W, H);
      }

      // Minimal tapered catcher silhouette beneath the plate (top-anchored around y=42)
      cCtx.save();
      cCtx.translate(W / 2, 44);
      cCtx.scale(cScale, cScale);
      cCtx.translate(-W / 2, -44);

      cCtx.fillStyle = bodyFill;
      cCtx.strokeStyle = isKiai ? auraFill : isFail ? "#ff5268" : "rgba(255,255,255,0.45)";
      cCtx.lineWidth = 4;
      cCtx.beginPath();
      cCtx.moveTo(W * 0.14, 48);
      cCtx.lineTo(W * 0.86, 48);
      cCtx.lineTo(W * 0.68, 176);
      cCtx.quadraticCurveTo(W / 2, 204, W * 0.32, 176);
      cCtx.closePath();
      cCtx.fill();
      cCtx.stroke();

      // Center alignment chevron on pedestal (aligns with catcher hitbox center)
      cCtx.fillStyle = isFail ? "#ff5268" : isKiai ? auraFill : accentFill;
      cCtx.globalAlpha = isKiai ? 0.95 : 0.75;
      cCtx.beginPath();
      cCtx.roundRect(W / 2 - 48, 86, 96, 10, 5);
      cCtx.fill();
      cCtx.beginPath();
      cCtx.moveTo(W / 2 - 18, 118);
      cCtx.lineTo(W / 2 + 18, 118);
      cCtx.lineTo(W / 2, 144);
      cCtx.closePath();
      cCtx.fill();
      cCtx.globalAlpha = 1;
      cCtx.restore();

      // Top-anchored catch plate spanning full 612px @2x hitbox width (306px SD)
      const padX = Math.max(4, Math.ceil(plateOutline / 2));
      const plateW = W - padX * 2;
      const plateY = 6;
      const plateH = 42;
      const plateGrad = cCtx.createLinearGradient(0, plateY, 0, plateY + plateH);
      plateGrad.addColorStop(0, isKiai ? "#ffffff" : plateFill);
      plateGrad.addColorStop(0.32, plateFill);
      plateGrad.addColorStop(1, isKiai ? auraFill : plateFill);

      cCtx.fillStyle = plateGrad;
      cCtx.beginPath();
      cCtx.roundRect(padX, plateY, plateW, plateH, 16);
      cCtx.fill();
      cCtx.strokeStyle = isKiai ? "#ffffff" : isFail ? "#ff5268" : "#ffffff";
      cCtx.lineWidth = plateOutline;
      cCtx.stroke();

      // Specular catch-surface highlight line at top edge
      cCtx.fillStyle = "rgba(255,255,255,0.52)";
      cCtx.beginPath();
      cCtx.roundRect(padX + 26, plateY + 7, plateW - 52, 7, 3.5);
      cCtx.fill();

      canvases.set(name, cc);
    };
    drawCatcher("fruit-catcher-idle", cCatcherColor, cCatcherColor, cGlow, "idle");
    drawCatcher("fruit-catcher-kiai", cCatcherColor, cHyperColor, cHyperGlow, "kiai");
    drawCatcher("fruit-catcher-fail", "#ff5268", "#ff5268", Math.max(0.25, cGlow), "fail");
  }

  return canvases;
}
