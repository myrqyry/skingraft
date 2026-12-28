import { hexToRgbTuple } from "./ini.js";

export function startPreview(canvas, getState, getCanvases) {
  const ctx = canvas.getContext("2d");
  const frozen = new URLSearchParams(location.search).get("frozen") === "1";
  let t = 0;

  function drawFrame() {
    const state = getState();
    const sprites = getCanvases();
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = document.getElementById("toggleDarkBg")?.checked ? "#080a10" : "#1c2233";
    ctx.fillRect(0, 0, w, h);

    // Healthbar preview
    const hbg = sprites.get("scorebar-bg");
    const hcol = sprites.get("scorebar-colour");
    if (hbg) ctx.drawImage(hbg, 18, 14, 340, 48);
    if (hcol) ctx.drawImage(hcol, 24, 19, 250, 15);

    // Slider preview
    const showSlider = document.getElementById("toggleSlider")?.checked ?? true;
    const showApproach = document.getElementById("toggleApproach")?.checked ?? true;
    const [br, bg, bb] = hexToRgbTuple(state.colors.sliderBorder);
    const [tr, tg, tb] = hexToRgbTuple(state.colors.sliderTrack);

    if (showSlider) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineWidth = 112;
      ctx.strokeStyle = `rgb(${br},${bg},${bb})`;
      ctx.beginPath();
      ctx.moveTo(420, 460);
      ctx.bezierCurveTo(560, 260, 740, 520, 920, 320);
      ctx.stroke();

      ctx.lineWidth = 96;
      ctx.strokeStyle = `rgb(${tr},${tg},${tb})`;
      ctx.stroke();
      ctx.restore();
    }

    // Combo hitcircles (multiplicative tint simulation)
    const nodes = [
      { x: 270, y: 260, num: 1, combo: 0 },
      { x: 420, y: 460, num: 2, combo: 1 },
      { x: 920, y: 320, num: 3, combo: Math.min(2, state.colors.combos.length - 1) },
    ];

    const phase = frozen ? 0.35 : (t % 120) / 120;
    const hc = sprites.get("hitcircle");
    const hco = sprites.get("hitcircleoverlay");
    const ac = sprites.get("approachcircle");

    for (const n of nodes) {
      const hex = state.colors.combos[n.combo % state.colors.combos.length];
      const [r, g, b] = hexToRgbTuple(hex, state.colors);

      if (hc && state.circle.fadeMode !== "instafade") {
        // Offscreen multiplicative tint matching osu!stable/lazer
        const tmp = document.createElement("canvas");
        tmp.width = 128; tmp.height = 128;
        const tctx = tmp.getContext("2d");
        tctx.drawImage(hc, 0, 0, 128, 128);
        tctx.globalCompositeOperation = "multiply";
        tctx.fillStyle = `rgb(${r},${g},${b})`;
        tctx.fillRect(0, 0, 128, 128);
        tctx.globalCompositeOperation = "destination-in";
        tctx.drawImage(hc, 0, 0, 128, 128);
        ctx.drawImage(tmp, n.x - 64, n.y - 64, 128, 128);
      }

      const numSprite = sprites.get(`default-${n.num}`);
      if (!state.circle.overlayAboveNumber && hco) ctx.drawImage(hco, n.x - 64, n.y - 64, 128, 128);
      if (numSprite) {
        const nw = state.circle.fadeMode === "standard" ? 48 : 128;
        const nh = state.circle.fadeMode === "standard" ? 64 : 128;
        ctx.drawImage(numSprite, n.x - nw / 2, n.y - nh / 2, nw, nh);
      }
      if (state.circle.overlayAboveNumber && hco) ctx.drawImage(hco, n.x - 64, n.y - 64, 128, 128);

      if (showApproach && ac && n.num === 1) {
        const scale = 1 + (1 - phase) * 1.35;
        const size = 128 * scale;
        ctx.drawImage(ac, n.x - size / 2, n.y - size / 2, size, size);
      }
    }

    // Cursor preview
    const cur = sprites.get("cursor");
    const trl = sprites.get("cursortrail");
    const cx = frozen ? 660 : 640 + Math.cos(t * 0.04) * 180;
    const cy = frozen ? 370 : 360 + Math.sin(t * 0.06) * 110;
    if (trl) ctx.drawImage(trl, cx - 36, cy - 36, 48, 48);
    if (cur) ctx.drawImage(cur, cx - 28, cy - 28, 56, 56);

    if (!frozen) {
      t++;
      requestAnimationFrame(drawFrame);
    }
  }

  drawFrame();
  return { redraw: drawFrame };
}
