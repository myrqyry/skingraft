// Shared drawing primitives and theme grammar for all sprite renderers.

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}


export function drawCircleBase(ctx, size, state, tintRgb = [255, 255, 255]) {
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

export function drawCircleOverlay(ctx, size, state) {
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

export function drawDigitGlyph(ctx, w, h, ch, sizePx, weight, family, outline, shadow) {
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


export function computeFontFamily(state) {
  return state.fonts.customFontName ? `"${state.fonts.customFontName}", ${state.fonts.family}` : state.fonts.family;
}


export const drawModeCircleBase = (ctx, size, state, tintRgb, { scale = 1.0, borderWidth = 16, glowOpacity = 0.35, fillOpacity = state.circle.fillOpacity } = {}) => {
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

export const drawModeCircleOverlay = (ctx, size, state, { scale = 1.0, borderWidth = 16, rimColor = "#ffffff" } = {}) => {
  const isSnapContrast = state.circle.fadeMode !== "standard";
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

