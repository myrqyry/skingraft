import { makeCanvas, drawModeCircleBase, drawModeCircleOverlay } from "../theme.js";
import { hexToRgbTuple } from "../ini.js";

let blankSentinel = null;

function getBlankSentinel() {
  if (!blankSentinel) {
    const [c] = makeCanvas(1, 1);
    blankSentinel = c;
  }
  return blankSentinel;
}

export function renderTaiko(state) {
  const canvases = new Map();
  const modes = state.modes || {};
  const taikoCfg = modes.taiko || {};
  const importById = new Map((state.imports || []).map((i) => [i.id, i]));
  const resolveLocal = (name) => {
    const importId = state.sources?.get(name);
    if (!importId) return null;
    return importById.get(importId)?.files.get(name) ?? null;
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
    const railRgb = hexToRgbTuple(railColor, state.colors);

    // Taiko hit circles: 236x236 @2x (118x118 SD)
    const [thc, thcCtx] = makeCanvas(236, 236);
    drawModeCircleBase(thcCtx, 236, state, [255, 255, 255], { scale: noteScale, borderWidth: rimWidth, glowOpacity: glowStrength });
    canvases.set("taikohitcircle", thc);

    const [thco, thcoCtx] = makeCanvas(236, 236);
    drawModeCircleOverlay(thcoCtx, 236, state, { scale: noteScale, borderWidth: rimWidth, rimColor });
    canvases.set("taikohitcircleoverlay", thco);

    const [tbc, tbcCtx] = makeCanvas(236, 236);
    drawModeCircleBase(tbcCtx, 236, state, [255, 255, 255], { scale: Math.min(1.08, bigNoteScale * 0.85), borderWidth: rimWidth, glowOpacity: glowStrength });
    canvases.set("taikobigcircle", tbc);

    const [tbco, tbcoCtx] = makeCanvas(236, 236);
    drawModeCircleOverlay(tbcoCtx, 236, state, { scale: Math.min(1.08, bigNoteScale * 0.85), borderWidth: rimWidth, rimColor });
    canvases.set("taikobigcircleoverlay", tbco);

    // Mirrored drum halves: 180x400 @2x (90x200 SD) — rounded edge on left, flat cut on right
    const [tdi, tdiCtx] = makeCanvas(180, 400);
    tdiCtx.save();
    tdiCtx.beginPath();
    tdiCtx.arc(180, 200, 126, Math.PI * 0.5, Math.PI * 1.5);
    tdiCtx.closePath();
    const tdiGrad = tdiCtx.createRadialGradient(180, 200, 20, 180, 200, 126);
    tdiGrad.addColorStop(0, `rgba(${drumInnerRgb[0]},${drumInnerRgb[1]},${drumInnerRgb[2]},0.95)`);
    tdiGrad.addColorStop(1, `rgba(${Math.round(drumInnerRgb[0] * 0.72)},${Math.round(drumInnerRgb[1] * 0.72)},${Math.round(drumInnerRgb[2] * 0.72)},0.98)`);
    tdiCtx.fillStyle = tdiGrad;
    tdiCtx.fill();
    tdiCtx.strokeStyle = rimColor;
    tdiCtx.lineWidth = Math.max(4, rimWidth * 0.55);
    tdiCtx.stroke();
    tdiCtx.restore();
    canvases.set("taiko-drum-inner", tdi);

    const [tdo, tdoCtx] = makeCanvas(180, 400);
    tdoCtx.save();
    tdoCtx.beginPath();
    tdoCtx.arc(180, 200, 158, Math.PI * 0.5, Math.PI * 1.5);
    tdoCtx.lineTo(180, 74);
    tdoCtx.arc(180, 200, 126, Math.PI * 1.5, Math.PI * 0.5, true);
    tdoCtx.closePath();
    tdoCtx.fillStyle = `rgba(${drumOuterRgb[0]},${drumOuterRgb[1]},${drumOuterRgb[2]},0.92)`;
    tdoCtx.fill();
    tdoCtx.strokeStyle = rimColor;
    tdoCtx.lineWidth = Math.max(4, rimWidth * 0.45);
    tdoCtx.stroke();
    tdoCtx.restore();
    canvases.set("taiko-drum-outer", tdo);

    // taiko-bar-left: 362x400 @2x (181x200 SD)
    const [tbl, tblCtx] = makeCanvas(362, 400);
    tblCtx.fillStyle = state.hud.bgColor || "#141824";
    tblCtx.fillRect(0, 0, 362, 400);
    tblCtx.fillStyle = railColor;
    tblCtx.fillRect(0, 0, 362, 12);
    tblCtx.fillRect(0, 388, 362, 12);
    tblCtx.strokeStyle = "rgba(255,255,255,0.16)";
    tblCtx.lineWidth = 4;
    tblCtx.beginPath();
    tblCtx.arc(210, 200, 122, 0, Math.PI * 2);
    tblCtx.stroke();
    canvases.set("taiko-bar-left", tbl);

    // taiko-bar-right: 2048x400 @2x (1024x200 SD)
    const [tbr, tbrCtx] = makeCanvas(2048, 400);
    tbrCtx.fillStyle = "rgba(10,13,22,0.88)";
    tbrCtx.fillRect(0, 0, 2048, 400);
    tbrCtx.fillStyle = railColor;
    tbrCtx.globalAlpha = 0.72;
    tbrCtx.fillRect(0, 0, 2048, 10);
    tbrCtx.fillRect(0, 390, 2048, 10);
    tbrCtx.globalAlpha = 1;
    canvases.set("taiko-bar-right", tbr);

    // taiko-bar-right-glow: 2048x400 @2x (1024x200 SD)
    const [tbrg, tbrgCtx] = makeCanvas(2048, 400);
    const tbrgGrad = tbrgCtx.createLinearGradient(0, 0, 0, 400);
    tbrgGrad.addColorStop(0, `rgba(${railRgb[0]},${railRgb[1]},${railRgb[2]},${Math.min(0.65, Math.max(0.18, glowStrength * 0.85))})`);
    tbrgGrad.addColorStop(0.5, `rgba(${railRgb[0]},${railRgb[1]},${railRgb[2]},0.06)`);
    tbrgGrad.addColorStop(1, `rgba(${railRgb[0]},${railRgb[1]},${railRgb[2]},${Math.min(0.65, Math.max(0.18, glowStrength * 0.85))})`);
    tbrgCtx.fillStyle = tbrgGrad;
    tbrgCtx.fillRect(0, 0, 2048, 400);
    tbrgCtx.fillStyle = `rgba(${donRgb[0]},${donRgb[1]},${donRgb[2]},${Math.min(0.9, glowStrength + 0.25)})`;
    tbrgCtx.fillRect(0, 0, 2048, 14);
    tbrgCtx.fillRect(0, 386, 2048, 14);
    canvases.set("taiko-bar-right-glow", tbrg);

    // taiko-roll-middle: 4x512 @2x (2x256 SD)
    const [trm, trmCtx] = makeCanvas(4, 512);
    const rollGrad = trmCtx.createLinearGradient(0, 88, 0, 424);
    rollGrad.addColorStop(0, "#ffe066");
    rollGrad.addColorStop(0.5, "#f5b82e");
    rollGrad.addColorStop(1, "#e09f1f");
    trmCtx.fillStyle = rollGrad;
    trmCtx.fillRect(0, 96, 4, 320);
    trmCtx.fillStyle = rimColor;
    trmCtx.fillRect(0, 88, 4, 16);
    trmCtx.fillRect(0, 408, 4, 16);
    canvases.set("taiko-roll-middle", trm);

    // taiko-roll-end: 256x512 @2x (128x256 SD) — right half of circle
    const [tre, treCtx] = makeCanvas(256, 512);
    treCtx.save();
    treCtx.beginPath();
    treCtx.arc(0, 256, 168, -Math.PI * 0.5, Math.PI * 0.5);
    treCtx.closePath();
    const treGrad = treCtx.createLinearGradient(0, 88, 0, 424);
    treGrad.addColorStop(0, "#ffe066");
    treGrad.addColorStop(0.5, "#f5b82e");
    treGrad.addColorStop(1, "#e09f1f");
    treCtx.fillStyle = treGrad;
    treCtx.fill();
    treCtx.strokeStyle = rimColor;
    treCtx.lineWidth = 16;
    treCtx.beginPath();
    treCtx.arc(0, 256, 160, -Math.PI * 0.5, Math.PI * 0.5);
    treCtx.stroke();
    treCtx.restore();
    canvases.set("taiko-roll-end", tre);

    // taiko-barline: 8x350 @2x (4x175 SD)
    const [tbln, tblnCtx] = makeCanvas(8, 350);
    tblnCtx.fillStyle = "rgba(255,255,255,0.68)";
    tblnCtx.fillRect(2, 0, 4, 350);
    canvases.set("taiko-barline", tbln);

    // taiko-glow: 256x256 @2x (128x128 SD)
    const [tgw, tgwCtx] = makeCanvas(256, 256);
    const tgg = tgwCtx.createRadialGradient(128, 128, 20, 128, 128, 124);
    tgg.addColorStop(0, `rgba(${donRgb[0]},${donRgb[1]},${donRgb[2]},${Math.min(1, glowStrength)})`);
    tgg.addColorStop(1, "rgba(0,0,0,0)");
    tgwCtx.fillStyle = tgg;
    tgwCtx.fillRect(0, 0, 256, 256);
    canvases.set("taiko-glow", tgw);

    // Pippidon mascot frames (BottomLeft anchor, 0..6 per pose)
    const includePippidon = taikoCfg.includePippidon !== undefined ? Boolean(taikoCfg.includePippidon) : true;
    if (includePippidon) {
      const bodyRgb = hexToRgbTuple(taikoCfg.pippidonBodyColor || taikoCfg.donColor || "#ff66aa", state.colors);
      const accentRgb = hexToRgbTuple(taikoCfg.pippidonAccentColor || taikoCfg.katColor || "#58c4ff", state.colors);
      const pScale = Math.max(0.65, Math.min(1.4, Number(taikoCfg.pippidonScale ?? 1.0)));

      const drawPippidonPlaceholder = (pose, frameIdx) => {
        const [pc, pCtx] = makeCanvas(256, 256);
        const isKiai = pose === "kiai";
        const isClear = pose === "clear";
        const isFail = pose === "fail";
        const tPhase = frameIdx / 6;
        const bob = isKiai ? Math.sin(tPhase * Math.PI) * 14 : isClear ? Math.sin(tPhase * Math.PI) * 8 : isFail ? -tPhase * 4 : Math.sin(tPhase * Math.PI) * 5;
        const baseRgb = isFail ? [140, 152, 180] : isKiai ? accentRgb : bodyRgb;
        const baseHex = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;

        pCtx.save();
        // Grounded BottomLeft neutral silhouette frame
        pCtx.translate(128, 240);
        pCtx.scale(pScale, pScale);
        pCtx.translate(-128, -240 - bob);

        // Subtle ambient glow
        if (glowStrength > 0.02) {
          const hg = pCtx.createRadialGradient(128, 160, 16, 128, 160, 108);
          hg.addColorStop(0, `rgba(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]},${Math.min(0.45, glowStrength * (isKiai ? 0.85 : 0.45))})`);
          hg.addColorStop(1, "rgba(0,0,0,0)");
          pCtx.fillStyle = hg;
          pCtx.fillRect(0, 0, 256, 256);
        }

        // Neutral rounded mascot-frame card / default silhouette
        pCtx.fillStyle = `rgba(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]},0.16)`;
        pCtx.strokeStyle = `rgba(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]},0.85)`;
        pCtx.lineWidth = 4;
        pCtx.setLineDash([12, 8]);
        pCtx.beginPath();
        pCtx.roundRect(42, 48, 172, 190, 26);
        pCtx.fill();
        pCtx.stroke();
        pCtx.setLineDash([]);

        // Minimal silhouette pedestal / figure emblem
        pCtx.fillStyle = baseHex;
        pCtx.globalAlpha = isFail ? 0.45 : 0.72;
        pCtx.beginPath();
        pCtx.arc(128, 118, 30, 0, Math.PI * 2);
        pCtx.fill();
        pCtx.beginPath();
        pCtx.roundRect(88, 156, 80, 56, 22);
        pCtx.fill();
        pCtx.globalAlpha = 1;

        // Pose label badge
        pCtx.fillStyle = "rgba(10,13,22,0.78)";
        pCtx.beginPath();
        pCtx.roundRect(62, 200, 132, 26, 8);
        pCtx.fill();
        pCtx.fillStyle = "#eef1f8";
        pCtx.font = "700 13px ui-monospace, monospace";
        pCtx.textAlign = "center";
        pCtx.textBaseline = "middle";
        pCtx.fillText(`${pose.toUpperCase()} #${frameIdx}`, 128, 213);
        pCtx.restore();
        return pc;
      };

      for (const pose of ["idle", "kiai", "clear", "fail"]) {
        for (let i = 0; i <= 6; i++) {
          const k2x = `pippidon${pose}${i}@2x.png`;
          const k1x = `pippidon${pose}${i}.png`;
          const hasCustom = Boolean(resolveLocal(k2x) || resolveLocal(k1x));
          canvases.set(`pippidon${pose}${i}`, hasCustom ? getBlankSentinel() : drawPippidonPlaceholder(pose, i));
        }
      }
    }
  }

  return canvases;
}
