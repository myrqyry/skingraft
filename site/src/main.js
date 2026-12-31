import { DEFAULT_STATE, cloneState } from "./state.js";
import { buildZipCompressed, readZip } from "./zip.js";
import { buildSkinIni, buildSkinInfoJson } from "./ini.js";
import { generateHitsounds, hitsoundFileNames } from "./wav.js";
import { generateSpriteCanvases, encodeSpritesToPngFiles } from "./generators.js";
import { startPreview } from "./preview.js";
import { createImport, applyImportDefaults, removeImport, resolveImportedBytes, buildExportCredits, isMixableAsset, categorizeFile, iniOverrideKey } from "./mixer.js";

let state = cloneState(DEFAULT_STATE);
let currentSprites = new Map();
let spriteCache = null;
let pendingDirtyGroups = new Set();
let forceAllDirty = true;
let activeTab = "circles";
let previewController = null;
let galleryItems = [];
let lightboxIndex = 0;
let lastFocused = null;
let rebuildTimer = 0;
let rebuildSeq = 0;
let sheetDirty = true;

const el = (id) => document.getElementById(id);

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set);
}

function deepMergeObject(base, patch) {
  const out = isPlainObject(base) ? { ...base } : {};
  if (!isPlainObject(patch)) return out;
  for (const [k, v] of Object.entries(patch)) {
    if (k === "imports" || k === "sources" || k === "iniOverrides" || k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (Array.isArray(v)) out[k] = structuredClone(v);
    else if (isPlainObject(v) && isPlainObject(out[k])) out[k] = deepMergeObject(out[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

function syncMetaInputs() {
  const nameEl = el("metaNameInput");
  const authorEl = el("metaAuthorInput");
  if (nameEl && nameEl.value !== state.meta.name) nameEl.value = state.meta.name;
  if (authorEl && authorEl.value !== state.meta.author) authorEl.value = state.meta.author;
}

function markDirty(groups = "all") {
  if (groups === "all") {
    forceAllDirty = true;
    pendingDirtyGroups.clear();
    return;
  }
  const list = typeof groups === "string" ? [groups] : groups;
  for (const g of list) pendingDirtyGroups.add(g);
}

function refreshIniPreviews() {
  el("iniPreview").textContent = buildSkinIni(state);
  el("lazerPreview").textContent = buildSkinInfoJson(state);
}

function renderSpriteGrid(canvases) {
  const grid = el("spriteGrid");
  const frag = document.createDocumentFragment();
  for (const [name, canvas] of canvases.entries()) {
    const card = document.createElement("div");
    card.className = "sprite-card";
    const img = document.createElement("img");
    img.src = canvas.toDataURL("image/png");
    img.alt = `${name}@2x.png`;
    const label = document.createElement("span");
    label.textContent = `${name}@2x.png (${canvas.width}x${canvas.height})`;
    card.append(img, label);
    frag.appendChild(card);
  }
  grid.innerHTML = "";
  grid.appendChild(frag);
  sheetDirty = false;
}

function scheduleRebuild(delayMs = 100, dirtyGroups = "all") {
  markDirty(dirtyGroups);
  if (rebuildTimer) clearTimeout(rebuildTimer);
  el("statusBadge").textContent = "Updating...";
  rebuildTimer = setTimeout(() => {
    rebuildTimer = 0;
    rebuildAssets();
  }, delayMs);
}

function surfaceCount() {
  return currentSprites.size * (state.meta.includeSD ? 2 : 1);
}

async function rebuildAssets(dirtyGroups) {
  if (dirtyGroups !== undefined) markDirty(dirtyGroups);
  if (rebuildTimer) {
    clearTimeout(rebuildTimer);
    rebuildTimer = 0;
  }
  const effectiveDirty = forceAllDirty || !spriteCache
    ? "all"
    : [...pendingDirtyGroups];
  forceAllDirty = false;
  pendingDirtyGroups.clear();

  const seq = ++rebuildSeq;
  if (effectiveDirty === "all" || effectiveDirty.length > 0) {
    document.documentElement.dataset.showcaseReady = "false";
    el("statusBadge").textContent = "Rendering...";
    const { canvases, cache } = await generateSpriteCanvases(state, {
      dirtyGroups: effectiveDirty,
      cache: spriteCache,
    });
    if (seq !== rebuildSeq) return;
    currentSprites = canvases;
    spriteCache = cache;
    sheetDirty = true;
    if (el("sheetPane")?.classList.contains("active")) {
      renderSpriteGrid(canvases);
    }
    if (previewController) previewController.redraw();
  }

  refreshIniPreviews();

  el("statusBadge").textContent = `${surfaceCount()} PNGs ready`;
  document.documentElement.dataset.showcaseReady = "true";
}

function group(title, children) {
  const g = document.createElement("div");
  g.className = "group";
  const h = document.createElement("h3");
  h.textContent = title;
  g.append(h, ...children);
  return g;
}

function rangeField(label, value, min, max, step, onInput, dirtyGroups = "all") {
  const wrap = document.createElement("label");
  wrap.className = "field";
  const row = document.createElement("div");
  row.className = "field-row";
  const txt = document.createElement("span");
  txt.textContent = label;
  const val = document.createElement("strong");
  val.textContent = String(value);
  row.append(txt, val);
  const input = document.createElement("input");
  input.type = "range";
  input.min = min; input.max = max; input.step = step; input.value = value;
  input.addEventListener("input", () => {
    val.textContent = input.value;
    onInput(Number(input.value));
    scheduleRebuild(100, dirtyGroups);
  });
  wrap.append(row, input);
  return wrap;
}

function selectField(label, value, options, onChange, dirtyGroups = "all") {
  const wrap = document.createElement("label");
  wrap.className = "field";
  wrap.textContent = label;
  const sel = document.createElement("select");
  for (const [val, text] of options) {
    const o = document.createElement("option");
    o.value = val; o.textContent = text;
    if (val === value) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener("change", () => { onChange(sel.value); rebuildAssets(dirtyGroups); });
  wrap.appendChild(sel);
  return wrap;
}

function renderTabControls() {
  const host = el("controlsHost");
  host.innerHTML = "";

  if (activeTab === "circles") {
    host.append(
      group("Hitcircle & Fade Mode", [
        selectField("Fade Mode", state.circle.fadeMode, [
          ["standard", "Standard (Combo Colors)"],
          ["instafade", "Instafade (1.25x Baked Numbers)"],
          ["triplestack", "Triple-Stack (High-AR DT)"],
        ], (v) => { state.circle.fadeMode = v; }, ["circles", "fonts", "modes"]),
        rangeField("Diameter @2x (px)", state.circle.diameter2x, 180, 256, 2, (v) => { state.circle.diameter2x = v; }, ["circles", "modes"]),
        rangeField("Border Width (px)", state.circle.borderWidth, 4, 34, 1, (v) => { state.circle.borderWidth = v; }, ["circles", "modes"]),
        rangeField("Fill Opacity", state.circle.fillOpacity, 0, 1, 0.04, (v) => { state.circle.fillOpacity = v; }, ["circles", "modes"]),
        selectField("Fill Gradient", state.circle.fillGradient, [
          ["radial", "Radial"], ["linear", "Linear"], ["none", "Flat Solid"],
        ], (v) => { state.circle.fillGradient = v; }, ["circles", "modes"]),
        rangeField("Glow Opacity", state.circle.glowOpacity, 0, 0.8, 0.05, (v) => { state.circle.glowOpacity = v; }, ["circles", "modes"]),
      ]),
    );
  } else if (activeTab === "colors") {
    const paletteWrap = document.createElement("div");
    paletteWrap.className = "combo-list";
    state.colors.combos.forEach((hex, idx) => {
      const chip = document.createElement("label");
      chip.className = "combo-chip";
      const inp = document.createElement("input");
      inp.type = "color"; inp.value = hex;
      inp.addEventListener("input", () => { state.colors.combos[idx] = inp.value; scheduleRebuild(100, ["circles", "modes"]); });
      chip.append(inp, document.createTextNode(`C${idx + 1}`));
      paletteWrap.appendChild(chip);
    });
    host.append(
      group("Combo Colors (up to 8)", [
        paletteWrap,
        rangeField("Hue Shift", state.colors.hueShift, -180, 180, 5, (v) => { state.colors.hueShift = v; }, ["circles", "modes"]),
        rangeField("Saturation %", state.colors.saturation, 0, 160, 5, (v) => { state.colors.saturation = v; }, ["circles", "modes"]),
        rangeField("Brightness %", state.colors.brightness, 40, 150, 5, (v) => { state.colors.brightness = v; }, ["circles", "modes"]),
      ]),
      group("Sliders", [
        rangeField("Approach Width", state.circle.approachWidth, 4, 20, 1, (v) => { state.circle.approachWidth = v; }, ["circles"]),
      ]),
    );
  } else if (activeTab === "fonts") {
    const fontInput = document.createElement("input");
    fontInput.type = "file";
    fontInput.accept = ".ttf,.otf,.woff,.woff2";
    fontInput.addEventListener("change", async () => {
      const f = fontInput.files?.[0];
      if (!f) return;
      const buf = await f.arrayBuffer();
      const face = new FontFace("UserSkinFont", buf);
      await face.load();
      document.fonts.add(face);
      state.fonts.customFontName = "UserSkinFont";
      rebuildAssets(["fonts", "hud", "judgements"]);
    });
    host.append(
      group("Combo & Score Typography", [
        selectField("Default Numbers", state.fonts.defaultStyle, [
          ["numbers", "Numeric Digits (0-9)"],
          ["dots", "Minimalist Dots"],
          ["blank", "Blank / Numberless"],
        ], (v) => { state.fonts.defaultStyle = v; }, ["fonts"]),
        rangeField("Default Size", state.fonts.defaultSize, 40, 128, 2, (v) => { state.fonts.defaultSize = v; }, ["fonts"]),
        rangeField("HitCircleOverlap", state.fonts.hitCircleOverlap, -10, 40, 1, (v) => { state.fonts.hitCircleOverlap = v; }, ["fonts"]),
        rangeField("Score Size", state.fonts.scoreSize, 36, 92, 2, (v) => { state.fonts.scoreSize = v; }, ["fonts"]),
        fontInput,
      ]),
    );
  } else if (activeTab === "cursor") {
    host.append(
      group("Cursor & Trail", [
        rangeField("Cursor Size @2x", state.cursor.size2x, 48, 160, 4, (v) => { state.cursor.size2x = v; }, ["cursor"]),
        rangeField("Core Radius", state.cursor.coreRadius, 4, 32, 1, (v) => { state.cursor.coreRadius = v; }, ["cursor"]),
        selectField("Trail Mode", state.cursor.trailMode, [
          ["standard", "Standard Trail (cursortrail.png)"],
          ["long_additive", "Long Additive Trail (+ cursormiddle.png)"],
        ], (v) => { state.cursor.trailMode = v; }, ["cursor"]),
        rangeField("Followpoint Frames", state.cursor.followpointFrames, 1, 12, 1, (v) => { state.cursor.followpointFrames = v; }, ["cursor"]),
      ]),
    );
  } else if (activeTab === "hud") {
    const userWrap = document.createElement("label");
    userWrap.className = "field";
    userWrap.textContent = "Healthbar Username";
    const uInp = document.createElement("input");
    uInp.type = "text"; uInp.value = state.hud.username;
    uInp.addEventListener("input", () => { state.hud.username = uInp.value; rebuildAssets(["hud"]); });
    userWrap.appendChild(uInp);
    host.append(
      group("Healthbar & Judgements", [
        userWrap,
        selectField("300 Judgement", state.hud.judgementStyle, [
          ["minimal", "Show 300/100/50/X"],
          ["hidden300", "Hide 300 (Competitive)"],
        ], (v) => { state.hud.judgementStyle = v; }, ["judgements"]),
        rangeField("Slider Follow Opacity", state.hud.sliderFollowOpacity, 0.2, 1, 0.05, (v) => { state.hud.sliderFollowOpacity = v; }, ["hud"]),
      ]),
    );
  } else if (activeTab === "audio") {
    host.append(
      group("Hitsounds & osu!lazer Export", [
        selectField("Hitsound Synth", state.audio.preset, [
          ["clean_click", "Clean Click + Soft Clap"],
          ["soft_thock", "Soft Thock"],
          ["crisp_synth", "Crisp Synth"],
        ], (v) => { state.audio.preset = v; }, []),
        rangeField("Audio Volume", state.audio.volume, 0.1, 1, 0.05, (v) => { state.audio.volume = v; }, []),
      ]),
    );
  } else if (activeTab === "modes") {
    const checkRow = (label, checked, onChange, controlKey) => {
      const wrap = document.createElement("label");
      wrap.className = "mode-check-row";
      const txt = document.createElement("span");
      txt.textContent = label;
      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.checked = checked;
      if (controlKey) inp.dataset.modeControl = controlKey;
      inp.addEventListener("change", () => { onChange(inp.checked); rebuildAssets(["modes"]); });
      wrap.append(txt, inp);
      return wrap;
    };
    const colorRow = (label, value, onInput, controlKey) => {
      const wrap = document.createElement("label");
      wrap.className = "mode-color-row";
      const txt = document.createElement("span");
      txt.textContent = label;
      const inp = document.createElement("input");
      inp.type = "color";
      inp.value = value;
      if (controlKey) inp.dataset.modeControl = controlKey;
      inp.addEventListener("input", () => { onInput(inp.value); scheduleRebuild(100, ["modes"]); });
      wrap.append(txt, inp);
      return wrap;
    };
    const maniaKeysField = selectField("Preview Keycount", String(state.modes.maniaKeys), [
      ["4", "4K (D F J K)"],
      ["7", "7K (S D F Space J K L)"],
    ], (v) => { state.modes.maniaKeys = Number(v); }, ["modes"]);
    maniaKeysField.querySelector("select").dataset.modeControl = "maniaKeys";
    const maniaStyleField = selectField("Note Style", state.modes.maniaStyle, [
      ["bars", "Bars"],
      ["circles", "Circles"],
      ["arrows", "Arrows"],
    ], (v) => { state.modes.maniaStyle = v; }, ["modes"]);
    maniaStyleField.querySelector("select").dataset.modeControl = "maniaStyle";
    host.append(
      group("Multi-Mode DNA Graft", [
        checkRow("Include osu!taiko sprites", state.modes.includeTaiko, (v) => { state.modes.includeTaiko = v; }, "includeTaiko"),
        colorRow("Taiko Don", state.modes.taikoDon, (v) => { state.modes.taikoDon = v; }, "taikoDon"),
        colorRow("Taiko Kat", state.modes.taikoKat, (v) => { state.modes.taikoKat = v; }, "taikoKat"),
      ]),
      group("osu!catch", [
        checkRow("Include osu!catch sprites + INI", state.modes.includeCatch, (v) => { state.modes.includeCatch = v; }, "includeCatch"),
        colorRow("HyperDash Color", state.modes.catchHyperDash, (v) => { state.modes.catchHyperDash = v; }, "catchHyperDash"),
      ]),
      group("osu!mania", [
        checkRow("Include osu!mania sprites + 4K/7K INI", state.modes.includeMania, (v) => { state.modes.includeMania = v; }, "includeMania"),
        maniaKeysField,
        maniaStyleField,
      ]),
    );
  } else if (activeTab === "mixer") {
    host.append(...renderMixerControls());
  }
}

function activateTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".tab").forEach((t) => {
    const active = t.dataset.tab === tab;
    t.classList.toggle("active", active);
    t.setAttribute("aria-selected", String(active));
  });
  renderTabControls();
}

function generatedSurfaceNames() {
  const names = new Set();
  for (const base of currentSprites.keys()) {
    names.add(`${base}@2x.png`);
    if (state.meta.includeSD) names.add(`${base}.png`);
  }
  if (state.meta.includeHitsounds) {
    for (const n of hitsoundFileNames(state)) names.add(n);
  }
  return names;
}

function renderMixerControls() {
  const nodes = [];
  if (!state.imports.length) {
    const info = document.createElement("p");
    info.className = "mix-note";
    info.textContent = "No skins imported yet. Use Import .osk in the top bar to add skins, then mix their elements into the procedural skin below.";
    nodes.push(group("Imported Skins", [info]));
    return nodes;
  }
  const surface = generatedSurfaceNames();
  for (const imp of state.imports) {
    nodes.push(renderImportPanel(imp, surface));
  }
  return nodes;
}

function renderImportPanel(imp, surface) {
  const g = document.createElement("div");
  g.className = "group";

  const head = document.createElement("div");
  head.className = "mix-import-head";
  const title = document.createElement("strong");
  title.textContent = imp.name;
  const meta = document.createElement("span");
  meta.className = "mix-meta";
  meta.textContent = `${imp.files.size} files${imp.author ? ` · by ${imp.author}` : ""}`;
  const remove = document.createElement("button");
  remove.className = "btn btn-small";
  remove.type = "button";
  remove.textContent = "Remove";
  remove.dataset.mixRemove = imp.id;
  remove.addEventListener("click", () => {
    removeImport(state, imp.id);
    rebuildAssets("all").then(() => renderTabControls());
  });
  head.append(title, meta, remove);
  g.appendChild(head);

  const byCategory = new Map();
  for (const [name] of imp.files) {
    if (!isMixableAsset(name)) continue;
    const cat = categorizeFile(name);
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(name);
  }
  for (const [cat, names] of byCategory) {
    names.sort();
    const details = document.createElement("details");
    details.className = "mix-category";
    const summary = document.createElement("summary");
    const used = names.filter((n) => state.sources.get(n) === imp.id).length;
    summary.textContent = `${cat} — ${used}/${names.length} mixed`;
    details.appendChild(summary);
    for (const name of names) details.appendChild(renderMixFileRow(imp, name, surface));
    g.appendChild(details);
  }

  for (const [section, props] of imp.ini) {
    const rows = [...props.entries()].filter(([key]) => !(section.toLowerCase() === "general" && ["name", "author", "version"].includes(key.toLowerCase())));
    if (!rows.length) continue;
    const details = document.createElement("details");
    details.className = "mix-category";
    const summary = document.createElement("summary");
    const applied = rows.filter(([key]) => state.iniOverrides.has(iniOverrideKey(section, key))).length;
    summary.textContent = `skin.ini [${section}] — ${applied}/${rows.length} applied`;
    const applyAll = document.createElement("button");
    applyAll.className = "btn btn-small";
    applyAll.type = "button";
    applyAll.textContent = "Apply whole section";
    applyAll.addEventListener("click", () => {
      for (const [key, value] of rows) {
        state.iniOverrides.set(iniOverrideKey(section, key), { section, key, value, importId: imp.id });
      }
      rebuildAssets().then(() => renderTabControls());
    });
    details.appendChild(summary);
    details.appendChild(applyAll);
    for (const [key, value] of rows) details.appendChild(renderSettingRow(imp, section, key, value));
    g.appendChild(details);
  }
  return g;
}

function renderMixFileRow(imp, name, surface) {
  const row = document.createElement("div");
  row.className = "mix-file-row";
  const label = document.createElement("span");
  label.className = "mix-file-name";
  label.textContent = name;
  label.title = name;
  const sel = document.createElement("select");
  sel.dataset.mixFile = name;
    const noneLabel = surface.has(name) ? "Procedural (SkinGraft)" : "Excluded";
  const options = [["", noneLabel]];
  for (const other of state.imports) {
    if (other.files.has(name)) options.push([other.id, other.name]);
  }
  for (const [val, text] of options) {
    const o = document.createElement("option");
    o.value = val;
    o.textContent = text;
    if ((state.sources.get(name) || "") === val) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener("change", () => {
    if (sel.value) state.sources.set(name, sel.value);
    else state.sources.delete(name);
    rebuildAssets("all");
  });
  row.append(label, sel);
  return row;
}

function renderSettingRow(imp, section, key, value) {
  const row = document.createElement("label");
  row.className = "mix-setting-row";
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.dataset.mixKey = iniOverrideKey(section, key);
  cb.checked = state.iniOverrides.has(iniOverrideKey(section, key));
  cb.addEventListener("change", () => {
    if (cb.checked) {
      state.iniOverrides.set(iniOverrideKey(section, key), { section, key, value, importId: imp.id });
    } else {
      state.iniOverrides.delete(iniOverrideKey(section, key));
    }
    rebuildAssets();
  });
  const kv = document.createElement("span");
  kv.textContent = `${key}: ${value}`;
  kv.title = `${key}: ${value}`;
  row.append(cb, kv);
  return row;
}

async function exportOsk() {
  const badge = el("statusBadge");
  const prevText = badge.textContent;
  if (rebuildTimer || forceAllDirty || pendingDirtyGroups.size > 0) {
    await rebuildAssets();
  }
  badge.textContent = "Packaging .osk...";
  try {
    const pngFiles = await encodeSpritesToPngFiles(currentSprites, state);
    const output = new Map();
    for (const [name, data] of pngFiles.entries()) output.set(name, data);
    if (state.meta.includeHitsounds) {
      for (const [name, data] of generateHitsounds(state).entries()) {
        output.set(name, resolveImportedBytes(state, name) ?? data);
      }
    }
    for (const [name, importId] of state.sources) {
      if (output.has(name)) continue;
      const imp = state.imports.find((i) => i.id === importId);
      const data = imp?.files.get(name);
      if (data) output.set(name, data);
    }
    output.set("skin.ini", new TextEncoder().encode(buildSkinIni(state)));
    if (state.meta.lazerCompatible) {
      output.set("skininfo.json", new TextEncoder().encode(buildSkinInfoJson(state)));
    }
    const credits = await buildExportCredits(state, output);
    if (credits) output.set("credits.ini", new TextEncoder().encode(credits));

    const entries = [...output.entries()].map(([name, data]) => ({ name, data }));
    const blob = await buildZipCompressed(entries);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${state.meta.name.replace(/[^\w.-]+/g, "_")}.osk`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    badge.textContent = `${pngFiles.size} PNGs ready`;
  } catch (err) {
    console.error("Export failed", err);
    badge.textContent = prevText || "Export failed";
  }
}

async function loadGallery() {
  try {
    const res = await fetch("./screenshots/manifest.json");
    if (!res.ok) return;
    galleryItems = await res.json();
    const grid = el("galleryGrid");
    grid.innerHTML = "";
    galleryItems.forEach((item, idx) => {
      const card = document.createElement("article");
      card.className = "gallery-card";
      card.tabIndex = 0;
      const img = document.createElement("img");
      img.src = `./screenshots/${item.file}`;
      img.alt = item.alt;
      img.width = item.width;
      img.height = item.height;
      img.loading = idx === 0 ? "eager" : "lazy";
      const cap = document.createElement("div");
      cap.className = "cap";
      const strong = document.createElement("strong");
      strong.textContent = item.title;
      cap.append(strong, document.createTextNode(item.caption));
      card.append(img, cap);
      const open = () => openLightbox(idx);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      grid.appendChild(card);
    });
  } catch { /* manifest optional before initial capture */ }
}

function openLightbox(idx) {
  if (!galleryItems.length) return;
  lastFocused = document.activeElement;
  lightboxIndex = (idx + galleryItems.length) % galleryItems.length;
  const item = galleryItems[lightboxIndex];
  el("lbImg").src = `./screenshots/${item.file}`;
  el("lbImg").alt = item.alt;
  el("lbCaption").textContent = `${item.title} — ${item.caption}`;
  if (!el("lightbox").open) el("lightbox").showModal();
}

function closeLightbox() {
  el("lightbox").close();
  lastFocused?.focus();
}

function wireEvents() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => activateTab(btn.dataset.tab));
  });

  document.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      const mode = btn.dataset.preview;
      ["gameplayPane", "sheetPane", "iniPane"].forEach((id) => el(id).classList.toggle("active", id.startsWith(mode)));
      if (mode === "sheet" && sheetDirty) renderSpriteGrid(currentSprites);
    });
  });

  document.querySelectorAll(".mode-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mode-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const next = btn.dataset.stageMode;
      state.modes.previewMode = next;
      // Ensure Gameplay pane is visible when switching stage mode
      document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.preview === "gameplay"));
      ["gameplayPane", "sheetPane", "iniPane"].forEach((id) => el(id).classList.toggle("active", id === "gameplayPane"));
      previewController?.setMode(next);
    });
  });

  ["toggleApproach", "toggleSlider", "toggleDarkBg"].forEach((id) => {
    el(id).addEventListener("change", () => previewController?.redraw());
  });

  el("exportOskBtn").addEventListener("click", exportOsk);
  el("exportPresetBtn").addEventListener("click", () => {
    const serializable = { ...state, imports: undefined, sources: undefined, iniOverrides: undefined };
    const blob = new Blob([JSON.stringify(serializable, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
      a.download = "skingraft-preset.json";
    a.click();
  });

  el("importOskInput").addEventListener("change", async (e) => {
    const list = [...(e.target.files || [])];
    e.target.value = "";
    if (!list.length) return;
    let imported = 0;
    for (const f of list) {
      try {
        const files = await readZip(await f.arrayBuffer());
        const imp = createImport(f.name, files);
        state.imports.push(imp);
        applyImportDefaults(state, imp);
        imported++;
      } catch (err) {
        console.error(`Failed to import ${f.name}`, err);
        el("statusBadge").textContent = `Import failed: ${f.name}`;
      }
    }
    if (!imported) return;
    await rebuildAssets("all");
    activateTab("mixer");
  });

  el("importPresetInput").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const parsed = JSON.parse(await f.text());
    const prevImports = state.imports;
    const prevSources = state.sources;
    const prevIniOverrides = state.iniOverrides;
    const merged = deepMergeObject(DEFAULT_STATE, parsed);
    state = cloneState(merged);
    state.imports = prevImports;
    state.sources = prevSources;
    state.iniOverrides = prevIniOverrides;
    syncMetaInputs();
    await rebuildAssets("all");
    renderTabControls();
  });

  el("metaNameInput")?.addEventListener("input", (e) => {
    state.meta.name = e.target.value;
    refreshIniPreviews();
  });
  el("metaAuthorInput")?.addEventListener("input", (e) => {
    state.meta.author = e.target.value;
    refreshIniPreviews();
  });

  el("copyIniBtn").addEventListener("click", () => navigator.clipboard?.writeText(el("iniPreview").textContent));
  el("copyLazerBtn").addEventListener("click", () => navigator.clipboard?.writeText(el("lazerPreview").textContent));
  el("copyQuickBtn").addEventListener("click", () => navigator.clipboard?.writeText("git clone && pnpm install && pnpm showcase:build"));
  el("lbClose").addEventListener("click", closeLightbox);
  el("lbPrev").addEventListener("click", () => openLightbox(lightboxIndex - 1));
  el("lbNext").addEventListener("click", () => openLightbox(lightboxIndex + 1));
  el("lightbox").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeLightbox(); }
    if (e.key === "ArrowLeft") openLightbox(lightboxIndex - 1);
    if (e.key === "ArrowRight") openLightbox(lightboxIndex + 1);
  });
}

(async function init() {
  wireEvents();
  syncMetaInputs();
  renderTabControls();
  previewController = startPreview(el("previewCanvas"), () => state, () => currentSprites);
  await rebuildAssets("all");
  await loadGallery();
})();
