const SR = 44100;

function encodeWav(samples) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const writeStr = (off, s) => [...s].forEach((ch, i) => v.setUint8(off + i, ch.charCodeAt(0)));
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s * 32767, true);
  }
  return new Uint8Array(buf);
}

function synthTone(durSec, fn) {
  const n = Math.floor(SR * durSec);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / SR, i);
  return out;
}

const HITSOUND_SUFFIXES = ["hitnormal", "hitclap", "hitfinish", "hitwhistle", "slidertick", "sliderslide", "sliderwhistle"];

export function hitsoundFileNames() {
  const names = [];
  for (const set of ["normal", "soft", "drum"]) {
    for (const suffix of HITSOUND_SUFFIXES) names.push(`${set}-${suffix}.wav`);
  }
  names.push("combobreak.wav", "spinnerbonus.wav");
  return names;
}

const SET_TIMBRES = {
  normal: { freq: 230, snap: 0.45, noise: 1.0, bodyDecay: 55, whistleFreq: 1950, tickFreq: 920 },
  soft: { freq: 150, snap: 0.16, noise: 0.5, bodyDecay: 38, whistleFreq: 1600, tickFreq: 760 },
  drum: { freq: 195, snap: 0.75, noise: 1.5, bodyDecay: 70, whistleFreq: 2150, tickFreq: 1040 },
};

export function generateHitsounds(state) {
  const vol = state.audio.volume;
  const preset = state.audio.preset;
  const presetFreq = preset === "soft_thock" ? 0.72 : preset === "crisp_synth" ? 1.45 : 1;
  const presetSnap = preset === "soft_thock" ? 0.5 : preset === "crisp_synth" ? 1.15 : 1;

  const files = new Map();
  for (const set of ["normal", "soft", "drum"]) {
    const timbre = SET_TIMBRES[set];
    const freq = timbre.freq * presetFreq;
    const snapAmt = timbre.snap * presetSnap;

    const hitnormal = encodeWav(synthTone(0.085, (t) => {
      const body = Math.sin(2 * Math.PI * (freq * Math.exp(-t * 18)) * t) * Math.exp(-t * timbre.bodyDecay);
      const snap = (Math.random() * 2 - 1) * Math.exp(-t * 220) * snapAmt;
      return (body * 0.75 + snap) * vol;
    }));

    const hitclap = encodeWav(synthTone(0.11, (t) => {
      const noise = (Math.random() * 2 - 1) * Math.exp(-t * 42) * timbre.noise;
      const ping = Math.sin(2 * Math.PI * 1450 * t) * Math.exp(-t * 90);
      return (noise * 0.6 + ping * 0.25) * vol;
    }));

    const hitfinish = encodeWav(synthTone(0.22, (t) => {
      const crash = (Math.random() * 2 - 1) * Math.exp(-t * 16) * timbre.noise;
      const low = Math.sin(2 * Math.PI * 95 * Math.exp(-t * 8) * t) * Math.exp(-t * 20);
      return (crash * 0.45 + low * 0.55) * vol;
    }));

    const hitwhistle = encodeWav(synthTone(0.12, (t) => {
      return Math.sin(2 * Math.PI * (timbre.whistleFreq + 180 * Math.sin(t * 70)) * t) * Math.exp(-t * 32) * 0.45 * vol;
    }));

    const slidertick = encodeWav(synthTone(0.04, (t) => {
      return Math.sin(2 * Math.PI * timbre.tickFreq * t) * Math.exp(-t * 120) * 0.5 * vol;
    }));

    const silent = encodeWav(new Float32Array(256));
    const perSet = {
      hitnormal,
      hitclap,
      hitfinish,
      hitwhistle,
      slidertick,
      sliderslide: state.meta.silentSliderSlides ? silent : slidertick,
      sliderwhistle: state.meta.silentSliderSlides ? silent : hitwhistle,
    };
    for (const [name, buf] of Object.entries(perSet)) {
      files.set(`${set}-${name}.wav`, buf);
    }
  }

  files.set("combobreak.wav", encodeWav(synthTone(0.28, (t) => {
    return Math.sin(2 * Math.PI * (320 - t * 650) * t) * Math.exp(-t * 10) * 0.55 * vol;
  })));
  files.set("spinnerbonus.wav", encodeWav(synthTone(0.14, (t) => {
    return Math.sin(2 * Math.PI * (1200 + t * 900) * t) * Math.exp(-t * 22) * 0.45 * vol;
  })));

  return files;
}

let audioCtx = null;
let cachedKey = "";
const decodedBuffers = new Map();
let decodingPromise = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

async function ensureHitsoundsDecoded(state) {
  const ctx = getAudioContext();
  if (!ctx) return null;
  const key = `${state.audio.preset}:${state.audio.volume}:${state.meta.silentSliderSlides}`;
  if (cachedKey === key && decodedBuffers.size > 0) return ctx;
  if (decodingPromise && cachedKey === key) {
    await decodingPromise;
    return ctx;
  }
  cachedKey = key;
  decodedBuffers.clear();
  const wavMap = generateHitsounds(state);
  const targets = [
    "normal-hitnormal.wav",
    "normal-hitclap.wav",
    "normal-hitfinish.wav",
    "normal-hitwhistle.wav",
    "drum-hitnormal.wav",
    "drum-hitclap.wav",
    "drum-hitfinish.wav",
    "soft-hitclap.wav",
  ];
  decodingPromise = Promise.all(
    targets.map(async (name) => {
      const bytes = wavMap.get(name);
      if (!bytes) return;
      try {
        const bufCopy = bytes.slice().buffer;
        const decoded = await ctx.decodeAudioData(bufCopy);
        decodedBuffers.set(name, decoded);
      } catch { /* graceful no-op in headless/unsupported contexts */ }
    }),
  );
  await decodingPromise;
  decodingPromise = null;
  return ctx;
}

export async function playHitsound(name, state) {
  const ctx = await ensureHitsoundsDecoded(state);
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") await ctx.resume();
    const buf = decodedBuffers.get(name);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, state.audio.volume));
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(0);
  } catch { /* graceful no-op */ }
}
