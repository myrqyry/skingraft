// SVG import helpers: guide-layer stripping, frame slicing, rasterization, hitbox scan.
// Rasterization always goes through HTMLImageElement + blob URL, so SVG script content
// never executes in page context; script/foreignObject nodes are also stripped defensively.

export function canvasToPngBytes(canvas) {
  const dataUrl = canvas.toDataURL("image/png");
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function parseSvg(svgText) {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) throw new Error("Invalid SVG document");
  doc.querySelectorAll('[data-export="strip"]').forEach((n) => n.remove());
  doc.querySelectorAll("script, foreignObject").forEach((n) => n.remove());
  return doc;
}

async function rasterizeSvg(svgText, width, height) {
  const blob = new Blob([svgText], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("SVG rasterization failed"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(img, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Rasterize an SVG into one canvas per <g id="frame-N"> group (keyed by numeric N),
// or a single canvas under key 0 when the file has no frame groups.
export async function svgToPngFrames(svgText, width, height) {
  const probe = parseSvg(svgText);
  const ids = [...probe.documentElement.querySelectorAll('g[id^="frame-"]')]
    .map((g) => g.id)
    .sort((a, b) => parseInt(a.slice(6), 10) - parseInt(b.slice(6), 10));
  const targets = ids.length ? ids : [null];
  const frames = new Map();
  await Promise.all(targets.map(async (id) => {
    const doc = id ? probe.cloneNode(true) : probe;
    if (id) {
      doc.querySelectorAll('g[id^="frame-"]').forEach((g) => {
        if (g.id !== id) g.remove();
      });
    }
    const canvas = await rasterizeSvg(new XMLSerializer().serializeToString(doc.documentElement), width, height);
    frames.set(id ? parseInt(id.slice(6), 10) : 0, canvas);
  }));
  return frames;
}

// Count non-transparent pixels in the top `topPx` rows; > 0 means art intrudes
// into the reserved hitbox deadzone.
export function topClearanceViolations(canvas, topPx) {
  const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, topPx).data;
  let count = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 0) count++;
  }
  return count;
}

export function isSvgBytes(bytes) {
  const text = new TextDecoder().decode(bytes.slice(0, 256)).trimStart();
  return text.startsWith("<svg") || text.startsWith("<?xml");
}
