import { hexToRgbTuple } from "./ini.js";
import { playHitsound } from "./wav.js";

const activeControllers = new WeakMap();

export function startPreview(canvas, getState, getCanvases) {
  const prev = activeControllers.get(canvas);
  if (prev) prev.destroy();

  const ctx = canvas.getContext("2d");
  const frozen = new URLSearchParams(location.search).get("frozen") === "1";
  let t = 0;
  let frameStep = 1;
  let rafId = 0;
  let lastTime = 0;
  let destroyed = false;
  let activeMode = null;
  let cleanupModeListeners = () => {};

  const toggleSliderEl = document.getElementById("toggleSlider");
  const toggleApproachEl = document.getElementById("toggleApproach");
  const toggleDarkBgEl = document.getElementById("toggleDarkBg");
  const tintCache = new WeakMap();

  // Taiko state
  const taiko = {
    notes: [],
    nextSpawn: 0,
    flashDon: 0,
    flashKat: 0,
    flashFinisher: 0,
    lastDonKey: { key: "", time: 0 },
    lastKatKey: { key: "", time: 0 },
    combo: 0,
    lastJudge: "",
    judgeTimer: 0,
    kiaiTimer: 0,
    failTimer: 0,
    hitX: 280,
    trackY: 360,
  };

  // Catch state
  const catchSt = {
    fruits: [],
    nextSpawn: 0,
    catcherX: 640,
    targetX: 640,
    shiftHeld: false,
    leftHeld: false,
    rightHeld: false,
    trail: [],
    combo: 0,
    failTimer: 0,
    kiaiTimer: 0,
  };

  // Mania state
  const mania = {
    notes: [],
    nextSpawn: 0,
    pressed: new Set(),
    flash: new Map(),
    combo: 0,
    lastJudge: "",
    judgeTimer: 0,
  };

  function getActiveMode(state) {
    if (frozen) return "osu";
    return state.modes?.previewMode || "osu";
  }

  function rgbStr([r, g, b], a = 1) {
    return a === 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
  }

  function drawTintedSprite(spr, [r, g, b], x, y, dw, dh, tintW, tintH) {
    if (!spr) return;
    const tw = tintW || spr.width;
    const th = tintH || spr.height;
    const key = `${r},${g},${b},${tw},${th}`;
    let entries = tintCache.get(spr);
    if (!entries) {
      entries = new Map();
      tintCache.set(spr, entries);
    }
    let tinted = entries.get(key);
    if (!tinted) {
      if (entries.size >= 16) entries.clear();
      tinted = document.createElement("canvas");
      tinted.width = Math.max(1, tw);
      tinted.height = Math.max(1, th);
      const tctx = tinted.getContext("2d");
      tctx.drawImage(spr, 0, 0, tinted.width, tinted.height);
      tctx.globalCompositeOperation = "multiply";
      tctx.fillStyle = `rgb(${r},${g},${b})`;
      tctx.fillRect(0, 0, tinted.width, tinted.height);
      tctx.globalCompositeOperation = "destination-in";
      tctx.drawImage(spr, 0, 0, tinted.width, tinted.height);
      entries.set(key, tinted);
    }
    ctx.drawImage(tinted, x, y, dw, dh);
  }

  function seedModePreview(mode, state) {
    if (mode === "taiko" && taiko.notes.length === 0) {
      taiko.notes.push(
        { x: 520, type: "don", big: false, hit: false },
        { x: 700, type: "kat", big: false, hit: false },
        { x: 900, type: "don", big: true, hit: false },
        { x: 1100, type: "kat", big: true, hit: false },
      );
      taiko.nextSpawn = t + 28;
    } else if (mode === "catch" && catchSt.fruits.length === 0) {
      const cCfg = state.modes?.catch || {};
      catchSt.fruits.push(
        { x: 380, y: 260, vy: 3.8, kind: "fruit-apple", col: hexToRgbTuple(cCfg.appleColor || "#ff66aa", state.colors), r: 28, hyper: false },
        { x: 540, y: 200, vy: 4.1, kind: "fruit-pear", col: hexToRgbTuple(cCfg.pearColor || "#8ae9b4", state.colors), r: 28, hyper: true },
        { x: 700, y: 280, vy: 3.9, kind: "fruit-grapes", col: hexToRgbTuple(cCfg.grapesColor || "#a78bfa", state.colors), r: 28, hyper: false },
        { x: 860, y: 310, vy: 3.6, kind: "fruit-orange", col: hexToRgbTuple(cCfg.orangeColor || "#ffce6b", state.colors), r: 28, hyper: false },
        { x: 620, y: 370, vy: 4.2, kind: "fruit-drop", col: hexToRgbTuple(cCfg.dropColor || "#58c4ff", state.colors), r: 16, hyper: false },
      );
      catchSt.nextSpawn = t + 24;
    } else if (mode === "mania" && mania.notes.length === 0) {
      const kCount = Number(state.modes?.mania?.keys ?? state.modes?.maniaKeys) === 7 ? 7 : 4;
      for (let i = 0; i < kCount; i++) {
        mania.notes.push({ lane: i, y: 120 + (i % 3) * 115, hit: false });
      }
      mania.nextSpawn = t + 18;
    }
  }

  function attachListenersForMode(mode) {
    cleanupModeListeners();
    activeMode = mode;
    if (frozen || mode === "osu") {
      cleanupModeListeners = () => {};
      return;
    }

    if (mode === "taiko") {
      const onKeyDown = (e) => {
        if (e.repeat) return;
        const k = e.key.toLowerCase();
        if (!["d", "f", "j", "k"].includes(k)) return;
        const tag = document.activeElement?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const state = getState();
        const now = performance.now();
        const isDon = k === "f" || k === "j";
        let isFinisher = false;

        if (isDon) {
          taiko.flashDon = 1;
          if (taiko.lastDonKey.key && taiko.lastDonKey.key !== k && now - taiko.lastDonKey.time < 65) {
            isFinisher = true;
            taiko.flashFinisher = 1;
          }
          taiko.lastDonKey = { key: k, time: now };
          playHitsound(isFinisher ? "drum-hitfinish.wav" : "normal-hitnormal.wav", state);
        } else {
          taiko.flashKat = 1;
          if (taiko.lastKatKey.key && taiko.lastKatKey.key !== k && now - taiko.lastKatKey.time < 65) {
            isFinisher = true;
            taiko.flashFinisher = 1;
          }
          taiko.lastKatKey = { key: k, time: now };
          playHitsound(isFinisher ? "drum-hitfinish.wav" : "drum-hitclap.wav", state);
        }

        // Hit closest note
        const want = isDon ? "don" : "kat";
        let best = -1;
        let bestDist = 90;
        for (let i = 0; i < taiko.notes.length; i++) {
          const n = taiko.notes[i];
          if (n.hit) continue;
          const d = Math.abs(n.x - taiko.hitX);
          if (d < bestDist) { bestDist = d; best = i; }
        }
        if (best >= 0) {
          const note = taiko.notes[best];
          if (note.type === want && bestDist < 72) {
            note.hit = true;
            taiko.combo++;
            taiko.lastJudge = bestDist < 34 ? "300" : "100";
          } else {
            note.hit = true;
            taiko.combo = 0;
            taiko.lastJudge = "X";
          }
          taiko.judgeTimer = 28;
        }
      };
      window.addEventListener("keydown", onKeyDown);
      cleanupModeListeners = () => window.removeEventListener("keydown", onKeyDown);
      return;
    }

    if (mode === "catch") {
      const onMove = (e) => {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width) return;
        const relX = ((e.clientX - rect.left) / rect.width) * canvas.width;
        catchSt.targetX = Math.max(80, Math.min(canvas.width - 80, relX));
      };
      const onKeyDown = (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.key === "Shift") catchSt.shiftHeld = true;
        if (e.key === "ArrowLeft") catchSt.leftHeld = true;
        if (e.key === "ArrowRight") catchSt.rightHeld = true;
      };
      const onKeyUp = (e) => {
        if (e.key === "Shift") catchSt.shiftHeld = false;
        if (e.key === "ArrowLeft") catchSt.leftHeld = false;
        if (e.key === "ArrowRight") catchSt.rightHeld = false;
      };
      canvas.addEventListener("mousemove", onMove);
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      cleanupModeListeners = () => {
        canvas.removeEventListener("mousemove", onMove);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        catchSt.shiftHeld = false;
        catchSt.leftHeld = false;
        catchSt.rightHeld = false;
      };
      return;
    }

    if (mode === "mania") {
      const keysFor = (kCount) => kCount === 7 ? ["s", "d", "f", " ", "j", "k", "l"] : ["d", "f", "j", "k"];
      const onKeyDown = (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const state = getState();
        const kCount = Number(state.modes?.mania?.keys ?? state.modes?.maniaKeys) === 7 ? 7 : 4;
        const keys = keysFor(kCount);
        const k = e.key.toLowerCase();
        const lane = keys.indexOf(k);
        if (lane < 0) return;
        if (k === " ") e.preventDefault();
        if (mania.pressed.has(lane)) return;
        mania.pressed.add(lane);
        mania.flash.set(lane, 1);

        playHitsound(lane === 3 && kCount === 7 ? "soft-hitclap.wav" : "normal-hitnormal.wav", state);

        const hitPos = Number(state.modes?.mania?.hitPosition ?? 402);
        const hitY = Math.round(360 + ((hitPos - 240) / 240) * 260);
        let best = -1;
        let bestDist = 78;
        for (let i = 0; i < mania.notes.length; i++) {
          const n = mania.notes[i];
          if (n.hit || n.lane !== lane) continue;
          const d = Math.abs(n.y - hitY);
          if (d < bestDist) { bestDist = d; best = i; }
        }
        if (best >= 0) {
          mania.notes[best].hit = true;
          mania.combo++;
          mania.lastJudge = bestDist < 28 ? "300" : "100";
          mania.judgeTimer = 26;
        }
      };
      const onKeyUp = (e) => {
        const state = getState();
        const kCount = Number(state.modes?.mania?.keys ?? state.modes?.maniaKeys) === 7 ? 7 : 4;
        const lane = keysFor(kCount).indexOf(e.key.toLowerCase());
        if (lane >= 0) mania.pressed.delete(lane);
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      cleanupModeListeners = () => {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        mania.pressed.clear();
      };
    }
  }

  function drawStandard(state, sprites, w, h) {
    // Healthbar preview
    const hbg = sprites.get("scorebar-bg");
    const hcol = sprites.get("scorebar-colour");
    if (hbg) ctx.drawImage(hbg, 18, 14, 340, 48);
    if (hcol) ctx.drawImage(hcol, 24, 19, 250, 15);

    // Slider preview
    const showSlider = toggleSliderEl?.checked ?? true;
    const showApproach = toggleApproachEl?.checked ?? true;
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
        drawTintedSprite(hc, [r, g, b], n.x - 64, n.y - 64, 128, 128, 128, 128);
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
  }

  function drawTaiko(state, sprites, w, h) {
    const tCfg = state.modes?.taiko || {};
    const donRgb = hexToRgbTuple(tCfg.donColor || state.modes?.taikoDon || "#ff66aa", state.colors);
    const katRgb = hexToRgbTuple(tCfg.katColor || state.modes?.taikoKat || "#58c4ff", state.colors);
    const drumInnerRgb = hexToRgbTuple(tCfg.drumInnerColor || tCfg.donColor || "#ff66aa", state.colors);
    const drumOuterRgb = hexToRgbTuple(tCfg.drumOuterColor || tCfg.katColor || "#58c4ff", state.colors);
    const rimRgb = hexToRgbTuple(tCfg.rimColor || "#ffffff", state.colors);
    const railRgb = hexToRgbTuple(tCfg.railColor || state.hud.accent || "#ff66aa", state.colors);
    const rimW = Math.max(1, Number(tCfg.rimWidth ?? 16) * 0.35);
    const glowBase = Math.max(0, Math.min(1, Number(tCfg.glowStrength ?? 0.45)));
    const noteScale = Math.max(0.65, Math.min(1.4, Number(tCfg.noteScale ?? 1.0)));
    const bigNoteScale = Math.max(0.85, Math.min(1.6, Number(tCfg.bigNoteScale ?? 1.25)));
    const trackY = taiko.trackY;
    const trackH = 196;

    // Healthbar
    const hbg = sprites.get("scorebar-bg");
    const hcol = sprites.get("scorebar-colour");
    if (hbg) ctx.drawImage(hbg, 18, 14, 340, 48);
    if (hcol) ctx.drawImage(hcol, 24, 19, 250, 15);

    // Pippidon mascot anchored BottomLeft above the Taiko track (BPM-synced 0 1 2 3 4 5 6 5 6 5 4 3 2 1 0)
    if (tCfg.includePippidon !== false) {
      const pipPose = taiko.failTimer > 0
        ? "fail"
        : (taiko.kiaiTimer > 0 || taiko.flashFinisher > 0.15)
          ? "kiai"
          : taiko.combo >= 4
            ? "clear"
            : "idle";
      const pipOrder = [0, 1, 2, 3, 4, 5, 6, 5, 6, 5, 4, 3, 2, 1, 0];
      const available = [];
      for (let i = 0; i <= 6; i++) {
        const s = sprites.get(`pippidon${pipPose}${i}`);
        if (s) available.push({ idx: i, spr: s });
      }
      const fallbackSpr = available.length === 0 ? sprites.get("pippidonidle0") : null;
      let pipSpr = fallbackSpr;
      if (available.length > 0) {
        const stepIdx = Math.floor(t * 0.22) % pipOrder.length;
        const targetFrame = pipOrder[stepIdx];
        const exact = available.find((a) => a.idx === targetFrame);
        pipSpr = exact ? exact.spr : available[stepIdx % available.length].spr;
      }
      if (pipSpr) {
        const pScale = Math.max(0.7, Math.min(1.35, Number(tCfg.pippidonScale ?? 1.0)));
        const maxH = Math.round(142 * pScale);
        const ratio = pipSpr.width && pipSpr.height ? pipSpr.width / pipSpr.height : 1;
        const drawH = maxH;
        const drawW = Math.round(maxH * ratio);
        const px = 22; // BottomLeft anchor
        const py = Math.round(trackY - trackH / 2 - drawH);
        ctx.drawImage(pipSpr, px, py, drawW, drawH);
      }
    }

    // Track lane (use generated taiko-bar-right when available)
    const barRight = sprites.get("taiko-bar-right");
    if (barRight) {
      ctx.drawImage(barRight, 192, trackY - trackH / 2, w - 192, trackH);
    } else {
      ctx.fillStyle = "rgba(10,13,22,0.9)";
      ctx.fillRect(0, trackY - trackH / 2, w, trackH);
    }
    const barRightGlow = sprites.get("taiko-bar-right-glow");
    if (barRightGlow && (taiko.kiaiTimer > 0 || taiko.flashFinisher > 0.1 || taiko.flashDon > 0.2)) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.85, Math.max(taiko.kiaiTimer > 0 ? 0.5 : 0, taiko.flashFinisher * 0.7, taiko.flashDon * 0.25));
      ctx.drawImage(barRightGlow, 192, trackY - trackH / 2, w - 192, trackH);
      ctx.restore();
    }
    const barlineSpr = sprites.get("taiko-barline");
    if (barlineSpr) {
      const spacing = 220;
      const scroll = (t * 6.5) % spacing;
      for (let bx = w - scroll; bx > 192; bx -= spacing) {
        ctx.drawImage(barlineSpr, bx, trackY - trackH / 2, 4, trackH);
      }
    }
    ctx.fillStyle = rgbStr(railRgb);
    ctx.fillRect(0, trackY - trackH / 2, w, 5);
    ctx.fillRect(0, trackY + trackH / 2 - 5, w, 5);

    // Drum panel left (use generated taiko-bar-left when available)
    const barLeft = sprites.get("taiko-bar-left");
    if (barLeft) {
      ctx.drawImage(barLeft, 0, trackY - trackH / 2, 192, trackH);
    } else {
      ctx.fillStyle = state.hud.bgColor || "#141824";
      ctx.fillRect(0, trackY - trackH / 2, 192, trackH);
    }

    // Taiko glow behind judgement ring
    const tGlow = sprites.get("taiko-glow");
    const glowAlpha = Math.max(glowBase * 0.65, taiko.flashFinisher * 0.85, taiko.flashDon * 0.65, taiko.flashKat * 0.5);
    if (glowAlpha > 0.01) {
      if (tGlow) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, glowAlpha);
        ctx.drawImage(tGlow, taiko.hitX - 110, trackY - 110, 220, 220);
        ctx.restore();
      } else {
        const fg = ctx.createRadialGradient(taiko.hitX, trackY, 10, taiko.hitX, trackY, 128);
        fg.addColorStop(0, rgbStr(donRgb, Math.min(1, glowAlpha)));
        fg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(taiko.hitX, trackY, 128, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Mini drum visual (mirrored halves: left half + horizontally flipped right half)
    const drumX = 96;
    const drumR = 64;
    const drumOuter = sprites.get("taiko-drum-outer");
    const drumInner = sprites.get("taiko-drum-inner");
    const drawMirroredHalf = (spr, cx, cy, halfW, h, alpha) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(spr, cx - halfW, cy - h / 2, halfW, h);
      ctx.translate(cx, cy);
      ctx.scale(-1, 1);
      ctx.drawImage(spr, -halfW, -h / 2, halfW, h);
      ctx.restore();
    };
    if (drumOuter) {
      drawMirroredHalf(drumOuter, drumX, trackY, 68, 152, 0.78 + taiko.flashKat * 0.22);
    } else {
      ctx.fillStyle = rgbStr(drumOuterRgb, 0.35 + taiko.flashKat * 0.6);
      ctx.beginPath();
      ctx.arc(drumX, trackY, drumR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgbStr(rimRgb, 0.9);
      ctx.lineWidth = rimW;
      ctx.stroke();
    }

    if (drumInner) {
      drawMirroredHalf(drumInner, drumX, trackY, 68, 152, 0.85 + taiko.flashDon * 0.15);
    } else {
      ctx.fillStyle = rgbStr(drumInnerRgb, 0.45 + taiko.flashDon * 0.55);
      ctx.beginPath();
      ctx.arc(drumX, trackY, drumR * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgbStr(rimRgb, 0.95);
      ctx.lineWidth = Math.max(2, rimW * 0.6);
      ctx.stroke();
    }

    // Hit target ring
    ctx.strokeStyle = rgbStr(rimRgb, 0.55);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(taiko.hitX, trackY, 46, 0, Math.PI * 2);
    ctx.stroke();

    // Draw notes from live tinted sprites when available
    const noteSpr = sprites.get("taikohitcircle");
    const noteOvl = sprites.get("taikohitcircleoverlay");
    const bigSpr = sprites.get("taikobigcircle");
    const bigOvl = sprites.get("taikobigcircleoverlay");

    for (const n of taiko.notes) {
      if (n.hit) continue;
      const r = n.big ? 46 * bigNoteScale : 42 * noteScale;
      const col = n.type === "don" ? donRgb : katRgb;
      const spr = n.big ? bigSpr : noteSpr;
      const ovl = n.big ? bigOvl : noteOvl;
      if (spr) {
        const size = r * 2.25;
        drawTintedSprite(spr, col, n.x - size / 2, trackY - size / 2, size, size);
        if (ovl) ctx.drawImage(ovl, n.x - size / 2, trackY - size / 2, size, size);
      } else {
        ctx.fillStyle = rgbStr(col, 0.92);
        ctx.beginPath();
        ctx.arc(n.x, trackY, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = rgbStr(rimRgb, 0.96);
        ctx.lineWidth = rimW;
        ctx.stroke();
        ctx.strokeStyle = "rgba(0,0,0,0.28)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(n.x, trackY, Math.max(4, r - rimW * 0.75), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Judgement & combo
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 32px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`${taiko.combo}x`, w - 28, 52);

    if (taiko.judgeTimer > 0) {
      ctx.textAlign = "center";
      ctx.font = "800 42px system-ui, sans-serif";
      ctx.fillStyle = taiko.lastJudge === "300" ? "#58c4ff" : taiko.lastJudge === "100" ? "#56e39f" : "#ff5268";
      ctx.fillText(taiko.lastJudge, taiko.hitX, trackY - 82);
    }

    ctx.textAlign = "center";
    ctx.font = "600 18px system-ui, sans-serif";
    ctx.fillStyle = "rgba(238,241,248,0.72)";
    ctx.fillText("Taiko Stage — F / J = Don · D / K = Kat · F+J or D+K = Big Finisher", w / 2, h - 32);
  }

  function drawCatch(state, sprites, w, h) {
    const cCfg = state.modes?.catch || {};
    const hdRgb = hexToRgbTuple(cCfg.hyperDashColor || state.modes?.catchHyperDash || "#ff4466", state.colors);
    const railRgb = hexToRgbTuple(cCfg.railColor || cCfg.hyperDashColor || "#ff4466", state.colors);
    const catcherRgb = hexToRgbTuple(cCfg.catcherColor || "#58c4ff", state.colors);
    const cScale = Math.max(0.7, Math.min(1.35, Number(cCfg.catcherScale ?? 1.0)));
    const trailW = Math.round(156 * (0.85 + 0.15 * cScale));
    const hdGlow = Math.max(0, Math.min(1, Number(cCfg.hyperDashGlow ?? 0.6)));
    const cGlow = Math.max(0, Math.min(1, Number(cCfg.glowStrength ?? 0.35)));
    const rimW = Math.max(1, Number(cCfg.rimWidth ?? 16) * 0.25);
    const kindColor = {
      "fruit-apple": hexToRgbTuple(cCfg.appleColor || "#ff66aa", state.colors),
      "fruit-pear": hexToRgbTuple(cCfg.pearColor || "#8ae9b4", state.colors),
      "fruit-grapes": hexToRgbTuple(cCfg.grapesColor || "#a78bfa", state.colors),
      "fruit-orange": hexToRgbTuple(cCfg.orangeColor || "#ffce6b", state.colors),
      "fruit-bananas": hexToRgbTuple(cCfg.bananasColor || "#ffe066", state.colors),
      "fruit-drop": hexToRgbTuple(cCfg.dropColor || "#58c4ff", state.colors),
    };
    const railY = 580;

    // Healthbar
    const hbg = sprites.get("scorebar-bg");
    const hcol = sprites.get("scorebar-colour");
    if (hbg) ctx.drawImage(hbg, 18, 14, 340, 48);
    if (hcol) ctx.drawImage(hcol, 24, 19, 250, 15);

    // HyperDash glow halo around catcher plate
    const catcherGlowAlpha = catchSt.shiftHeld || catchSt.kiaiTimer > 0 ? Math.min(1, hdGlow) : Math.min(1, hdGlow * 0.55);
    if (catcherGlowAlpha > 0.01) {
      const hg = ctx.createRadialGradient(catchSt.catcherX, railY, 12, catchSt.catcherX, railY, 118);
      hg.addColorStop(0, rgbStr(hdRgb, catcherGlowAlpha));
      hg.addColorStop(1, rgbStr(hdRgb, 0));
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(catchSt.catcherX, railY, 118, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const tr of catchSt.trail) {
      ctx.fillStyle = rgbStr(hdRgb, tr.a * Math.max(0.25, hdGlow));
      ctx.beginPath();
      ctx.roundRect(tr.x - trailW / 2, railY - 12, trailW, 22, 11);
      ctx.fill();
    }

    // Rail
    ctx.strokeStyle = rgbStr(railRgb, 0.55);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(80, railY);
    ctx.lineTo(w - 80, railY);
    ctx.stroke();

    // Draw fruits (base + paired overlay so HyperDash outline comes from base)
    for (const f of catchSt.fruits) {
      if (f.caught) continue;
      const spr = sprites.get(f.kind);
      const ovl = f.kind !== "fruit-drop" ? sprites.get(`${f.kind}-overlay`) : null;
      const col = kindColor[f.kind] || f.col;
      if (cGlow > 0.02) {
        const fg = ctx.createRadialGradient(f.x, f.y, f.r * 0.4, f.x, f.y, f.r + 16);
        fg.addColorStop(0, rgbStr(col, Math.min(1, cGlow * 0.7)));
        fg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r + 16, 0, Math.PI * 2);
        ctx.fill();
      }
      if (f.hyper) {
        ctx.strokeStyle = rgbStr(hdRgb, Math.max(0.35, hdGlow));
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r + 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (spr) {
        ctx.drawImage(spr, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
        if (ovl) ctx.drawImage(ovl, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      } else {
        ctx.fillStyle = rgbStr(col, 0.92);
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = rimW;
        ctx.stroke();
      }
    }

    // Draw top-anchored catcher (preserving sprite aspect ratio; default 612x260 @2x -> 306x130 SD)
    const catcherKey = catchSt.failTimer > 0
      ? "fruit-catcher-fail"
      : (catchSt.kiaiTimer > 0 || catchSt.shiftHeld)
        ? "fruit-catcher-kiai"
        : "fruit-catcher-idle";

    const cspr = sprites.get(catcherKey);
    if (cspr) {
      const targetW = Math.round(184 * (0.85 + 0.15 * cScale));
      const ratio = cspr.width && cspr.height ? cspr.height / cspr.width : (260 / 612);
      const drawW = targetW;
      const drawH = Math.round(targetW * ratio);
      ctx.drawImage(cspr, catchSt.catcherX - drawW / 2, railY - 10, drawW, drawH);
    } else {
      ctx.fillStyle = catchSt.shiftHeld ? rgbStr(hdRgb, 0.95) : rgbStr(catcherRgb, 0.95);
      ctx.beginPath();
      ctx.roundRect(catchSt.catcherX - trailW / 2, railY - 12, trailW, 20, 10);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = rimW;
      ctx.stroke();
    }

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 32px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`${catchSt.combo}x`, w - 28, 52);

    ctx.textAlign = "center";
    ctx.font = "600 18px system-ui, sans-serif";
    ctx.fillStyle = "rgba(238,241,248,0.72)";
    ctx.fillText("Catch Stage — Move Mouse (or ←/→) · Hold Shift = HyperDash Afterimage", w / 2, h - 32);
  }

  function drawMania(state, sprites, w, h) {
    const mCfg = state.modes?.mania || {};
    const kCount = Number(mCfg.keys ?? state.modes?.maniaKeys) === 7 ? 7 : 4;
    const style = mCfg.style || state.modes?.maniaStyle || "bars";
    const baseLaneW = Number(mCfg.columnWidth ?? (kCount === 7 ? 52 : 68));
    const laneW = Math.max(44, Math.min(120, Math.round(baseLaneW * (kCount === 7 ? 1.12 : 1.28))));
    const stageW = kCount * laneW;
    const stageX = Math.round((w - stageW) / 2);
    const hitPos = Number(mCfg.hitPosition ?? 402);
    const hitY = Math.round(360 + ((hitPos - 240) / 240) * 260);
    const noteH = Math.max(18, Math.min(64, Math.round(Number(mCfg.noteHeight ?? 44) * 0.72)));
    const mBorder = Math.max(1, Math.min(10, Number(mCfg.borderWidth ?? 4)));
    const mGlow = Math.max(0, Math.min(1, Number(mCfg.glowStrength ?? 0.55)));

    // Prune stale notes/pressed/flash if keycount decreased from 7K to 4K
    mania.notes = mania.notes.filter((n) => n.lane < kCount);
    for (const lane of [...mania.pressed]) {
      if (lane >= kCount) mania.pressed.delete(lane);
    }
    for (const lane of [...mania.flash.keys()]) {
      if (lane >= kCount) mania.flash.delete(lane);
    }

    const c1 = hexToRgbTuple(mCfg.noteColor1 || "#58c4ff", state.colors);
    const c2 = hexToRgbTuple(mCfg.noteColor2 || "#ff66aa", state.colors);
    const cS = hexToRgbTuple(mCfg.noteColorS || "#ffce6b", state.colors);
    const pressRgb = hexToRgbTuple(mCfg.keyPressColor || "#ffffff", state.colors);
    const stageBorderRgb = hexToRgbTuple(mCfg.stageBorderColor || state.hud.accent || "#ff66aa", state.colors);
    const judgeLineRgb = hexToRgbTuple(mCfg.judgementLineColor || state.colors.sliderBorder || "#d2e0f5", state.colors);
    const keyLabels = kCount === 7 ? ["S", "D", "F", "SPC", "J", "K", "L"] : ["D", "F", "J", "K"];

    const laneColor = (i) => {
      if (kCount === 7) return i === 3 ? cS : (i === 1 || i === 5 ? c2 : c1);
      return i === 1 || i === 2 ? c2 : c1;
    };
    const laneKeySuffix = (i) => {
      if (kCount === 7) return i === 3 ? "S" : (i === 1 || i === 5 ? "2" : "1");
      return i === 1 || i === 2 ? "2" : "1";
    };

    // Healthbar
    const hbg = sprites.get("scorebar-bg");
    const hcol = sprites.get("scorebar-colour");
    if (hbg) ctx.drawImage(hbg, 18, 14, 340, 48);
    if (hcol) ctx.drawImage(hcol, 24, 19, 250, 15);

    // Stage background + side rails
    ctx.fillStyle = "rgba(8,10,18,0.92)";
    ctx.fillRect(stageX, 0, stageW, h);
    const stageLeftSpr = sprites.get("mania-stage-left");
    const stageRightSpr = sprites.get("mania-stage-right");
    if (stageLeftSpr) {
      ctx.drawImage(stageLeftSpr, stageX - 24, 0, 24, h);
    } else {
      ctx.fillStyle = rgbStr(stageBorderRgb);
      ctx.fillRect(stageX - 8, 0, 8, h);
    }
    if (stageRightSpr) {
      ctx.drawImage(stageRightSpr, stageX + stageW, 0, 24, h);
    } else {
      ctx.fillStyle = rgbStr(stageBorderRgb);
      ctx.fillRect(stageX + stageW, 0, 8, h);
    }

    // Lane dividers & subtle receptor/press glow
    for (let i = 0; i < kCount; i++) {
      const lx = stageX + i * laneW;
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
      ctx.stroke();

      const fl = mania.flash.get(i) || 0;
      const alpha = mania.pressed.has(i) ? Math.max(0.2, mGlow * 0.65) : Math.max(mGlow * 0.22, fl * Math.max(0.25, mGlow * 0.6));
      if (alpha > 0.01) {
        const g = ctx.createLinearGradient(0, hitY, 0, hitY - 220);
        g.addColorStop(0, rgbStr(mania.pressed.has(i) ? pressRgb : laneColor(i), alpha));
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(lx, hitY - 220, laneW, 220);
      }
    }

    // Judgement line
    ctx.fillStyle = rgbStr(judgeLineRgb, 0.95);
    ctx.fillRect(stageX, hitY - 3, stageW, 6);

    // Draw notes
    for (const n of mania.notes) {
      if (n.hit) continue;
      const lx = stageX + n.lane * laneW;
      const cx = lx + laneW / 2;
      const col = laneColor(n.lane);
      const suf = laneKeySuffix(n.lane);
      const spr = sprites.get(`mania-note${suf}`);

      if (spr) {
        if (style === "bars") ctx.drawImage(spr, lx + 4, n.y - noteH / 2, laneW - 8, noteH);
        else {
          const s = Math.max(32, Math.min(laneW - 6, noteH + 20));
          ctx.drawImage(spr, cx - s / 2, n.y - s / 2, s, s);
        }
      } else if (style === "circles") {
        ctx.fillStyle = rgbStr(col, 0.95);
        ctx.beginPath();
        ctx.arc(cx, n.y, Math.min(laneW * 0.38, noteH * 0.72), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = mBorder;
        ctx.stroke();
      } else if (style === "arrows") {
        const s = Math.min(laneW * 0.38, noteH * 0.72);
        ctx.fillStyle = rgbStr(col, 0.95);
        ctx.beginPath();
        ctx.moveTo(cx, n.y - s);
        ctx.lineTo(cx + s, n.y);
        ctx.lineTo(cx + s * 0.45, n.y);
        ctx.lineTo(cx + s * 0.45, n.y + s);
        ctx.lineTo(cx - s * 0.45, n.y + s);
        ctx.lineTo(cx - s * 0.45, n.y);
        ctx.lineTo(cx - s, n.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = mBorder;
        ctx.stroke();
      } else {
        ctx.fillStyle = rgbStr(col, 0.95);
        ctx.beginPath();
        ctx.roundRect(lx + 4, n.y - noteH / 2, laneW - 8, noteH, 6);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = mBorder;
        ctx.stroke();
      }
    }

    // Keycaps below judgement line
    for (let i = 0; i < kCount; i++) {
      const lx = stageX + i * laneW;
      const isDown = mania.pressed.has(i);
      const col = laneColor(i);
      const suf = laneKeySuffix(i);
      const spr = sprites.get(`mania-key${suf}${isDown ? "D" : ""}`);
      if (spr) {
        ctx.drawImage(spr, lx + 2, hitY + 6, laneW - 4, 118);
      } else {
        ctx.fillStyle = isDown ? rgbStr(pressRgb, 0.75) : "rgba(18,22,36,0.92)";
        ctx.beginPath();
        ctx.roundRect(lx + 4, hitY + 10, laneW - 8, 108, 8);
        ctx.fill();
        ctx.strokeStyle = isDown ? rgbStr(pressRgb) : rgbStr(col, 0.75);
        ctx.lineWidth = isDown ? mBorder + 2 : Math.max(2, mBorder * 0.7);
        ctx.stroke();
      }
      ctx.fillStyle = isDown ? rgbStr(pressRgb) : "rgba(238,241,248,0.65)";
      ctx.font = "700 15px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(keyLabels[i], lx + laneW / 2, hitY + 72);
    }

    // Combo & judgement
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 32px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`${mania.combo}x`, w - 28, 52);

    if (mania.judgeTimer > 0) {
      ctx.textAlign = "center";
      ctx.font = "800 36px system-ui, sans-serif";
      ctx.fillStyle = mania.lastJudge === "300" ? "#58c4ff" : "#56e39f";
      ctx.fillText(mania.lastJudge, w / 2, 220);
    }

    ctx.textAlign = "left";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillStyle = "rgba(238,241,248,0.62)";
    ctx.fillText(
      kCount === 7 ? "Mania 7K — S D F Space J K L" : "Mania 4K — D F J K",
      20,
      h - 20,
    );
  }

  function stepSimulation(step) {
    if (destroyed || frozen || step <= 0) return;
    const state = getState();
    const w = canvas.width;
    const h = canvas.height;
    const mode = getActiveMode(state);

    t += step;

    if (mode === "taiko") {
      if (taiko.flashFinisher > 0.02) taiko.flashFinisher *= Math.pow(0.86, step);
      else taiko.flashFinisher = 0;
      taiko.flashDon *= Math.pow(0.82, step);
      taiko.flashKat *= Math.pow(0.82, step);

      if (t >= taiko.nextSpawn) {
        const pattern = ["don", "kat", "don", "don", "kat", "kat", "don", "kat"];
        const type = pattern[Math.floor(t / 28) % pattern.length];
        const big = Math.random() < 0.22;
        taiko.notes.push({ x: w + 60, type, big, hit: false });
        taiko.nextSpawn = t + 28 + Math.floor(Math.random() * 14);
      }

      for (const n of taiko.notes) {
        n.x -= 6.5 * step;
        if (!n.hit && !n.missed && n.x < taiko.hitX - 88) {
          n.missed = true;
          taiko.combo = 0;
          taiko.failTimer = 24;
          taiko.lastJudge = "X";
          taiko.judgeTimer = 20;
        }
      }
      taiko.notes = taiko.notes.filter((n) => n.x > -80 && !n.hit);

      if (taiko.judgeTimer > 0) {
        taiko.judgeTimer = Math.max(0, taiko.judgeTimer - step);
      }
      if (taiko.kiaiTimer > 0) taiko.kiaiTimer = Math.max(0, taiko.kiaiTimer - step);
      if (taiko.failTimer > 0) taiko.failTimer = Math.max(0, taiko.failTimer - step);
      return;
    }

    if (mode === "catch") {
      const railY = 580;
      const speed = catchSt.shiftHeld ? 22 : 12;
      if (catchSt.leftHeld) catchSt.targetX = Math.max(80, catchSt.targetX - speed * step);
      if (catchSt.rightHeld) catchSt.targetX = Math.min(w - 80, catchSt.targetX + speed * step);
      const lerp = catchSt.shiftHeld ? 0.36 : 0.18;
      catchSt.catcherX += (catchSt.targetX - catchSt.catcherX) * (1 - Math.pow(1 - lerp, step));

      if (catchSt.shiftHeld) {
        catchSt.trail.push({ x: catchSt.catcherX, a: 0.7 });
        if (catchSt.trail.length > 10) catchSt.trail.shift();
      }
      for (const tr of catchSt.trail) {
        tr.a *= Math.pow(0.84, step);
      }
      catchSt.trail = catchSt.trail.filter((tr) => tr.a > 0.04);

      if (t >= catchSt.nextSpawn) {
        const cCfg = state.modes?.catch || {};
        const kinds = ["fruit-apple", "fruit-pear", "fruit-grapes", "fruit-orange", "fruit-bananas", "fruit-drop"];
        const cols = [
          cCfg.appleColor || "#ff66aa",
          cCfg.pearColor || "#8ae9b4",
          cCfg.grapesColor || "#a78bfa",
          cCfg.orangeColor || "#ffce6b",
          cCfg.bananasColor || "#ffe066",
          cCfg.dropColor || "#58c4ff",
        ];
        const idx = Math.floor(Math.random() * kinds.length);
        catchSt.fruits.push({
          x: 160 + Math.random() * (w - 320),
          y: -40,
          vy: 3.6 + Math.random() * 2.2,
          kind: kinds[idx],
          col: hexToRgbTuple(cols[idx], state.colors),
          r: idx === 5 ? 14 : 28,
          hyper: Math.random() < 0.16,
        });
        catchSt.nextSpawn = t + 26 + Math.floor(Math.random() * 18);
      }

      for (const f of catchSt.fruits) {
        f.y += f.vy * step;
        if (!f.caught && f.y >= railY - 20 && f.y <= railY + 26 && Math.abs(f.x - catchSt.catcherX) <= 68) {
          f.caught = true;
          catchSt.combo++;
          catchSt.kiaiTimer = f.hyper ? 28 : 10;
          playHitsound(f.hyper ? "drum-hitfinish.wav" : "normal-hitnormal.wav", state);
        } else if (!f.caught && f.y > h + 40) {
          f.caught = true;
          catchSt.combo = 0;
          catchSt.failTimer = 18;
        }
      }
      catchSt.fruits = catchSt.fruits.filter((f) => !f.caught && f.y <= h + 50);

      if (catchSt.failTimer > 0) catchSt.failTimer = Math.max(0, catchSt.failTimer - step);
      if (catchSt.kiaiTimer > 0) catchSt.kiaiTimer = Math.max(0, catchSt.kiaiTimer - step);
      return;
    }

    if (mode === "mania") {
      const kCount = Number(state.modes?.mania?.keys ?? state.modes?.maniaKeys) === 7 ? 7 : 4;
      for (const [lane, fl] of mania.flash.entries()) {
        if (fl > 0.02) mania.flash.set(lane, fl * Math.pow(0.84, step));
        else if (fl > 0) mania.flash.set(lane, 0);
      }

      if (t >= mania.nextSpawn) {
        const lane = Math.floor(Math.random() * kCount);
        mania.notes.push({ lane, y: -40, hit: false });
        mania.nextSpawn = t + (kCount === 7 ? 16 : 20);
      }

      for (const n of mania.notes) {
        n.y += 7.2 * step;
      }
      mania.notes = mania.notes.filter((n) => !n.hit && n.y < h + 40);

      if (mania.judgeTimer > 0) {
        mania.judgeTimer = Math.max(0, mania.judgeTimer - step);
      }
    }
  }

  function renderFrame() {
    if (destroyed) return;
    const state = getState();
    const sprites = getCanvases();
    const w = canvas.width;
    const h = canvas.height;
    const mode = getActiveMode(state);

    if (mode !== activeMode) attachListenersForMode(mode);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = toggleDarkBgEl?.checked ? "#080a10" : "#1c2233";
    ctx.fillRect(0, 0, w, h);

    if (mode === "taiko") drawTaiko(state, sprites, w, h);
    else if (mode === "catch") drawCatch(state, sprites, w, h);
    else if (mode === "mania") drawMania(state, sprites, w, h);
    else drawStandard(state, sprites, w, h);
  }

  const gameplayPane = document.getElementById("gameplayPane");
  const paneActive = () => !document.hidden && !!gameplayPane?.classList.contains("active");
  let paneObserver = null;

  function tick(now) {
    rafId = 0;
    if (destroyed || frozen) return;
    if (!paneActive()) {
      lastTime = 0;
      return;
    }
    const dt = lastTime === 0 ? 0 : Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
    lastTime = now;
    frameStep = dt * 60;
    stepSimulation(frameStep);
    renderFrame();
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (destroyed || frozen || rafId || !paneActive()) return;
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  }

  function updateActive() {
    if (destroyed) return;
    lastTime = 0;
    if (paneActive()) {
      startLoop();
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  const onVisibilityChange = () => {
    updateActive();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  if (gameplayPane) {
    paneObserver = new MutationObserver(updateActive);
    paneObserver.observe(gameplayPane, { attributes: true, attributeFilter: ["class"] });
  }

  renderFrame();
  startLoop();

  const controller = {
    redraw: renderFrame,
    setMode(mode) {
      const state = getState();
      if (state.modes) state.modes.previewMode = mode;
      lastTime = 0;
      if (!frozen) {
        attachListenersForMode(mode);
        seedModePreview(mode, state);
      }
      renderFrame();
      startLoop();
    },
    destroy() {
      destroyed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (paneObserver) paneObserver.disconnect();
      cleanupModeListeners();
      if (activeControllers.get(canvas) === controller) activeControllers.delete(canvas);
    },
  };
  activeControllers.set(canvas, controller);
  return controller;
}
