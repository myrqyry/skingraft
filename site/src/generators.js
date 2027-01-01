import { resolveImportedBytes } from "./mixer.js";
import { computeFontFamily, makeCanvas } from "./theme.js";
import { renderCircles, renderFonts, renderCursor, renderHud, renderJudgements } from "./renderers/std.js";
import { renderTaiko } from "./renderers/taiko.js";
import { renderCatch } from "./renderers/catch.js";
import { renderMania } from "./renderers/mania.js";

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


const ALL_SPRITE_GROUPS = ["circles", "fonts", "cursor", "hud", "judgements", "modes"];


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
    Boolean(t.includePippidon ?? true),
    t.pippidonBodyColor || "",
    t.pippidonAccentColor || "",
    Number(t.pippidonScale ?? 1.0),
    Boolean(c.enabled ?? m.includeCatch),
    c.appleColor || "",
    c.pearColor || "",
    c.grapesColor || "",
    c.orangeColor || "",
    c.bananasColor || "",
    c.dropColor || "",
    Number(c.rimWidth ?? 16),
    Number(c.glowStrength ?? 0.35),
    c.hyperDashColor || "",
    Number(c.hyperDashGlow ?? 0.6),
    c.catcherColor || "",
    c.catcherBodyColor || "",
    c.catcherAccentColor || "",
    Number(c.catcherScale ?? 1.0),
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

  if (dirty.has("circles") || !groups.has("circles")) groups.set("circles", renderCircles(state, isInstafade));
  if (dirty.has("fonts") || !groups.has("fonts")) groups.set("fonts", renderFonts(state, isInstafade, isTriple));
  if (dirty.has("cursor") || !groups.has("cursor")) groups.set("cursor", renderCursor(state));
  if (dirty.has("hud") || !groups.has("hud")) groups.set("hud", renderHud(state));
  if (dirty.has("judgements") || !groups.has("judgements")) groups.set("judgements", renderJudgements(state));
  if (dirty.has("modes") || !groups.has("modes")) {
    const modes = new Map();
    for (const render of [renderTaiko, renderCatch, renderMania]) {
      for (const [base, canvas] of render(state)) modes.set(base, canvas);
    }
    groups.set("modes", modes);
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
