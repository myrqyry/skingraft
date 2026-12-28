import { DEFAULT_STATE, cloneState } from "./state.js";
import { buildZip, readZip } from "./zip.js";
import { buildSkinIni, buildSkinInfoJson } from "./ini.js";
import { generateHitsounds } from "./wav.js";
import { generateAllSprites } from "./generators.js";
import { startPreview } from "./preview.js";

let state = cloneState(DEFAULT_STATE);
let currentSprites = new Map();
let currentPngFiles = new Map();
let activeTab = "circles";
let previewController = null;
let galleryItems = [];
let lightboxIndex = 0;
let lastFocused = null;

const el = (id) => document.getElementById(id);

async function rebuildAssets() {
  document.documentElement.dataset.showcaseReady = "false";
  el("statusBadge").textContent = "Rendering...";
  const { canvases, files } = await generateAllSprites(state);
  currentSprites = canvases;
  currentPngFiles = files;

  el("iniPreview").textContent = buildSkinIni(state);
  el("lazerPreview").textContent = buildSkinInfoJson(state);

  const grid = el("spriteGrid");
  grid.innerHTML = "";
  for (const [name, canvas] of canvases.entries()) {
    const card = document.createElement("div");
    card.className = "sprite-card";
    const img = document.createElement("img");
    img.src = canvas.toDataURL("image/png");
    img.alt = `${name}@2x.png`;
    const label = document.createElement("span");
    label.textContent = `${name}@2x.png (${canvas.width}x${canvas.height})`;
    card.append(img, label);
    grid.appendChild(card);
  }

  if (previewController) previewController.redraw();
  el("statusBadge").textContent = `${files.size} PNGs ready`;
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

function rangeField(label, value, min, max, step, onInput) {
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
    rebuildAssets();
  });
  wrap.append(row, input);
  return wrap;
}

function selectField(label, value, options, onChange) {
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
  sel.addEventListener("change", () => { onChange(sel.value); rebuildAssets(); });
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
        ], (v) => { state.circle.fadeMode = v; }),
        rangeField("Diameter @2x (px)", state.circle.diameter2x, 180, 256, 2, (v) => { state.circle.diameter2x = v; }),
        rangeField("Border Width (px)", state.circle.borderWidth, 4, 34, 1, (v) => { state.circle.borderWidth = v; }),
        rangeField("Fill Opacity", state.circle.fillOpacity, 0, 1, 0.04, (v) => { state.circle.fillOpacity = v; }),
        selectField("Fill Gradient", state.circle.fillGradient, [
          ["radial", "Radial"], ["linear", "Linear"], ["none", "Flat Solid"],
        ], (v) => { state.circle.fillGradient = v; }),
        rangeField("Glow Opacity", state.circle.glowOpacity, 0, 0.8, 0.05, (v) => { state.circle.glowOpacity = v; }),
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
      inp.addEventListener("input", () => { state.colors.combos[idx] = inp.value; rebuildAssets(); });
      chip.append(inp, document.createTextNode(`C${idx + 1}`));
      paletteWrap.appendChild(chip);
    });
    host.append(
      group("Combo Colors (up to 8)", [
        paletteWrap,
        rangeField("Hue Shift", state.colors.hueShift, -180, 180, 5, (v) => { state.colors.hueShift = v; }),
        rangeField("Saturation %", state.colors.saturation, 0, 160, 5, (v) => { state.colors.saturation = v; }),
        rangeField("Brightness %", state.colors.brightness, 40, 150, 5, (v) => { state.colors.brightness = v; }),
      ]),
      group("Sliders", [
        rangeField("Approach Width", state.circle.approachWidth, 4, 20, 1, (v) => { state.circle.approachWidth = v; }),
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
      rebuildAssets();
    });
    host.append(
      group("Combo & Score Typography", [
        selectField("Default Numbers", state.fonts.defaultStyle, [
          ["numbers", "Numeric Digits (0-9)"],
          ["dots", "Minimalist Dots"],
          ["blank", "Blank / Numberless"],
        ], (v) => { state.fonts.defaultStyle = v; }),
        rangeField("Default Size", state.fonts.defaultSize, 40, 128, 2, (v) => { state.fonts.defaultSize = v; }),
        rangeField("HitCircleOverlap", state.fonts.hitCircleOverlap, -10, 40, 1, (v) => { state.fonts.hitCircleOverlap = v; }),
        rangeField("Score Size", state.fonts.scoreSize, 36, 92, 2, (v) => { state.fonts.scoreSize = v; }),
        fontInput,
      ]),
    );
  } else if (activeTab === "cursor") {
    host.append(
      group("Cursor & Trail", [
        rangeField("Cursor Size @2x", state.cursor.size2x, 48, 160, 4, (v) => { state.cursor.size2x = v; }),
        rangeField("Core Radius", state.cursor.coreRadius, 4, 32, 1, (v) => { state.cursor.coreRadius = v; }),
        selectField("Trail Mode", state.cursor.trailMode, [
          ["standard", "Standard Trail (cursortrail.png)"],
          ["long_additive", "Long Additive Trail (+ cursormiddle.png)"],
        ], (v) => { state.cursor.trailMode = v; }),
        rangeField("Followpoint Frames", state.cursor.followpointFrames, 1, 12, 1, (v) => { state.cursor.followpointFrames = v; }),
      ]),
    );
  } else if (activeTab === "hud") {
    const userWrap = document.createElement("label");
    userWrap.className = "field";
    userWrap.textContent = "Healthbar Username";
    const uInp = document.createElement("input");
    uInp.type = "text"; uInp.value = state.hud.username;
    uInp.addEventListener("input", () => { state.hud.username = uInp.value; rebuildAssets(); });
    userWrap.appendChild(uInp);
    host.append(
      group("Healthbar & Judgements", [
        userWrap,
        selectField("300 Judgement", state.hud.judgementStyle, [
          ["minimal", "Show 300/100/50/X"],
          ["hidden300", "Hide 300 (Competitive)"],
        ], (v) => { state.hud.judgementStyle = v; }),
        rangeField("Slider Follow Opacity", state.hud.sliderFollowOpacity, 0.2, 1, 0.05, (v) => { state.hud.sliderFollowOpacity = v; }),
      ]),
    );
  } else if (activeTab === "audio") {
    host.append(
      group("Hitsounds & osu!lazer Export", [
        selectField("Hitsound Synth", state.audio.preset, [
          ["clean_click", "Clean Click + Soft Clap"],
          ["soft_thock", "Soft Thock"],
          ["crisp_synth", "Crisp Synth"],
        ], (v) => { state.audio.preset = v; }),
        rangeField("Audio Volume", state.audio.volume, 0.1, 1, 0.05, (v) => { state.audio.volume = v; }),
      ]),
    );
  } else if (activeTab === "mixer") {
    const info = document.createElement("p");
    info.style.fontSize = "0.82rem";
    info.style.color = "var(--muted)";
    info.textContent = `Imported files preserved for mixing: ${state.importedFiles.size} (${state.overrides.size} active sprite overrides).`;
    host.append(group("Imported .osk Mixer", [info]));
  }
}

async function exportOsk() {
  const entries = [];
  entries.push({ name: "skin.ini", data: new TextEncoder().encode(buildSkinIni(state)) });
  if (state.meta.lazerCompatible) {
    entries.push({ name: "skininfo.json", data: new TextEncoder().encode(buildSkinInfoJson(state)) });
  }
  for (const [name, data] of currentPngFiles.entries()) {
    entries.push({ name, data });
  }
  if (state.meta.includeHitsounds) {
    for (const [name, data] of generateHitsounds(state).entries()) {
      entries.push({ name, data: state.overrides.has(name) ? state.importedFiles.get(name) : data });
    }
  }
  // Preserve osu!lazer layout JSONs (MainHUDComponents.json, Playfield.json, SongSelect.json) if imported
  for (const lazerJson of ["MainHUDComponents.json", "Playfield.json", "SongSelect.json"]) {
    if (state.importedFiles.has(lazerJson)) {
      entries.push({ name: lazerJson, data: state.importedFiles.get(lazerJson) });
    }
  }
  const blob = buildZip(entries);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${state.meta.name.replace(/[^\w.-]+/g, "_")}.osk`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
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
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => { t.classList.remove("active"); t.setAttribute("aria-selected", "false"); });
      btn.classList.add("active"); btn.setAttribute("aria-selected", "true");
      activeTab = btn.dataset.tab;
      renderTabControls();
    });
  });

  document.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      const mode = btn.dataset.preview;
      ["gameplayPane", "sheetPane", "iniPane"].forEach((id) => el(id).classList.toggle("active", id.startsWith(mode)));
    });
  });

  ["toggleApproach", "toggleSlider", "toggleDarkBg"].forEach((id) => {
    el(id).addEventListener("change", () => previewController?.redraw());
  });

  el("exportOskBtn").addEventListener("click", exportOsk);
  el("exportPresetBtn").addEventListener("click", () => {
    const serializable = { ...state, importedFiles: undefined, overrides: undefined };
    const blob = new Blob([JSON.stringify(serializable, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "skincraft-preset.json";
    a.click();
  });

  el("importOskInput").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const files = await readZip(await f.arrayBuffer());
    state.importedFiles = files;
    state.overrides = new Set([...files.keys()].filter((k) => k.endsWith(".png") || k.endsWith(".wav")));
    activeTab = "mixer";
    renderTabControls();
    rebuildAssets();
  });

  el("importPresetInput").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const parsed = JSON.parse(await f.text());
    state = cloneState({ ...DEFAULT_STATE, ...parsed });
    renderTabControls();
    rebuildAssets();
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
  renderTabControls();
  previewController = startPreview(el("previewCanvas"), () => state, () => currentSprites);
  await rebuildAssets();
  await loadGallery();
})();
