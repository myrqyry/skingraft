import { mapLimit } from "./zip.js";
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

const encodedPngCache = new WeakMap();
const decodedImportCache = new WeakMap();
const downsampleCache = new WeakMap();
let asyncEncodeBlockedUntil = 0;

async function canvasToPngBytesAsync(canvas) {
  const cached = encodedPngCache.get(canvas);
  if (cached) return cached;
  let bytes = null;
  // Circuit breaker: when async toBlob encodes stall (e.g. software canvas),
  // fall back to sync encoding and probe async again after a short cooldown,
  // instead of making every canvas wait on a slow async encode.
  if (typeof canvas.toBlob === "function" && Date.now() >= asyncEncodeBlockedUntil) {
    try {
      const blob = await new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          resolve(null);
        }, 250);
        canvas.toBlob((b) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(b);
        }, "image/png");
      });
      if (blob) bytes = new Uint8Array(await blob.arrayBuffer());
    } catch {
      bytes = null;
    }
    if (!bytes) asyncEncodeBlockedUntil = Date.now() + 1000;
  }
  if (!bytes) bytes = canvasToPngBytes(canvas);
  encodedPngCache.set(canvas, bytes);
  return bytes;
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

function downsampleHalfCached(srcCanvas) {
  let cached = downsampleCache.get(srcCanvas);
  if (!cached) {
    cached = downsampleHalf(srcCanvas);
    downsampleCache.set(srcCanvas, cached);
  }
  return cached;
}

async function imageBytesToCanvas(bytes) {
  const cached = decodedImportCache.get(bytes);
  if (cached) return cached;
  try {
    const bmp = await createImageBitmap(new Blob([bytes]));
    const [c, ctx] = makeCanvas(bmp.width, bmp.height);
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    decodedImportCache.set(bytes, c);
    return c;
  } catch { return null; }
}


const ALL_SPRITE_GROUPS = ["circles", "fonts", "cursor", "hud", "judgements", "taiko", "catch", "mania"];


function computeTaikoKey(state) {
  const m = state.modes || {};
  const t = m.taiko || {};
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
  ]);
}

function computeCatchKey(state) {
  const m = state.modes || {};
  const c = m.catch || {};
  return JSON.stringify([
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
  ]);
}

function computeManiaKey(state) {
  const m = state.modes || {};
  const mn = m.mania || {};
  return JSON.stringify([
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
    if (g === "modes") {
      dirty.add("taiko");
      dirty.add("catch");
      dirty.add("mania");
    } else if (ALL_SPRITE_GROUPS.includes(g)) {
      dirty.add(g);
    }
  }

  const fontFamily = computeFontFamily(state);
  if (cache.lastFadeMode !== state.circle.fadeMode) {
    dirty.add("circles");
    dirty.add("fonts");
    dirty.add("taiko");
    dirty.add("catch");
    dirty.add("mania");
  }
  if (cache.lastTaikoKey !== computeTaikoKey(state)) dirty.add("taiko");
  if (cache.lastCatchKey !== computeCatchKey(state)) dirty.add("catch");
  if (cache.lastManiaKey !== computeManiaKey(state)) dirty.add("mania");
  if (cache.lastFontFamily !== fontFamily) {
    dirty.add("fonts");
    dirty.add("hud");
    dirty.add("judgements");
  }
  if (dirty.has("circles") && state.circle.fadeMode !== "standard") dirty.add("fonts");
  return dirty;
}


export async function generateSpriteCanvases(state, { dirtyGroups = "all", cache = null } = {}) {
  const isInstafade = state.circle.fadeMode === "instafade";
  const isTriple = state.circle.fadeMode === "triplestack";
  const fontFamily = computeFontFamily(state);
  const dirty = resolveDirtyGroups(dirtyGroups, state, cache);
  const groups = cache?.groups instanceof Map ? cache.groups : new Map();

  if (dirty.has("circles") || !groups.has("circles")) groups.set("circles", renderCircles(state, isInstafade));
  if (dirty.has("fonts") || !groups.has("fonts")) groups.set("fonts", renderFonts(state, isInstafade, isTriple));
  if (dirty.has("cursor") || !groups.has("cursor")) groups.set("cursor", renderCursor(state));
  if (dirty.has("hud") || !groups.has("hud")) groups.set("hud", renderHud(state));
  if (dirty.has("judgements") || !groups.has("judgements")) groups.set("judgements", renderJudgements(state));
  if (dirty.has("taiko") || !groups.has("taiko")) groups.set("taiko", renderTaiko(state));
  if (dirty.has("catch") || !groups.has("catch")) groups.set("catch", renderCatch(state));
  if (dirty.has("mania") || !groups.has("mania")) groups.set("mania", renderMania(state));

  // Merge procedural groups in deterministic order, then apply imported image overrides for preview/sheet
  const canvases = new Map();
  for (const groupName of ALL_SPRITE_GROUPS) {
    const groupMap = groups.get(groupName);
    if (!groupMap) continue;
    for (const [base, canvas2x] of groupMap.entries()) {
      canvases.set(base, canvas2x);
    }
  }

  const importById = new Map((state.imports || []).map((i) => [i.id, i]));
  const resolveLocal = (name) => {
    const importId = state.sources?.get(name);
    if (!importId) return null;
    return importById.get(importId)?.files.get(name) ?? null;
  };
  for (const base of [...canvases.keys()]) {
    const srcBytes = resolveLocal(`${base}@2x.png`) ?? resolveLocal(`${base}.png`);
    if (!srcBytes) continue;
    const decoded = await imageBytesToCanvas(srcBytes);
    if (decoded) canvases.set(base, decoded);
  }

  const nextCache = {
    groups,
    lastFadeMode: state.circle.fadeMode,
    lastFontFamily: fontFamily,
    lastTaikoKey: computeTaikoKey(state),
    lastCatchKey: computeCatchKey(state),
    lastManiaKey: computeManiaKey(state),
    rebuiltGroups: [...dirty],
  };
  return { canvases, cache: nextCache };
}

// Convert canvas map to PNG byte map (@2x + optional SD 1x), honoring imported overrides.
// ABI Linker rule: when an imported skin provides @2x but not 1x, derive the
// 1x by downsampling the imported @2x canvas, not the procedural 2x.

export async function encodeSpritesToPngFiles(canvases, state) {
  const importById = new Map((state.imports || []).map((i) => [i.id, i]));
  const resolveLocal = (name) => {
    const importId = state.sources?.get(name);
    if (!importId) return null;
    return importById.get(importId)?.files.get(name) ?? null;
  };
  const entries = [...canvases.entries()];
  const results = await mapLimit(entries, 6, async ([base, canvas2x]) => {
    const name2x = `${base}@2x.png`;
    const name1x = `${base}.png`;
    const imported2x = resolveLocal(name2x);
    const pairs = [[name2x, imported2x ?? await canvasToPngBytesAsync(canvas2x)]];
    if (state.meta.includeSD) {
      const imported1x = resolveLocal(name1x);
      if (imported1x) {
        pairs.push([name1x, imported1x]);
      } else {
        // canvas2x already holds the decoded imported @2x whenever an override
        // decoded successfully, so downsampling it preserves the ABI Linker rule.
        pairs.push([name1x, await canvasToPngBytesAsync(downsampleHalfCached(canvas2x))]);
      }
    }
    return pairs;
  });
  const files = new Map();
  for (const pairs of results) {
    for (const [name, bytes] of pairs) files.set(name, bytes);
  }
  return files;
}

export async function generateAllSprites(state) {
  const { canvases } = await generateSpriteCanvases(state, { dirtyGroups: "all" });
  const files = await encodeSpritesToPngFiles(canvases, state);
  return { canvases, files };
}
