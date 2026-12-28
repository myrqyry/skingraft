import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PNG } from "pngjs";

const SHOTS_DIR = path.resolve("site/public/screenshots");
const manifestPath = path.join(SHOTS_DIR, "manifest.json");

if (!fs.existsSync(manifestPath)) throw new Error("Missing manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (!Array.isArray(manifest) || manifest.length === 0) throw new Error("manifest.json must be non-empty");

const diskFiles = new Set(fs.readdirSync(SHOTS_DIR).filter((f) => f.endsWith(".png")));
const seenHashes = new Set();

function regionVariance(png, x0, y0, w, h) {
  let sum = 0, sumSq = 0, count = 0;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const i = (y * png.width + x) * 4;
      const lum = 0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2];
      sum += lum; sumSq += lum * lum; count++;
    }
  }
  const mean = sum / count;
  return sumSq / count - mean * mean;
}

for (const entry of manifest) {
  const fp = path.join(SHOTS_DIR, entry.file);
  if (!diskFiles.has(entry.file)) throw new Error(`Missing screenshot on disk: ${entry.file}`);
  diskFiles.delete(entry.file);

  const bytes = fs.readFileSync(fp);
  if (bytes.length === 0) throw new Error(`Zero-byte screenshot: ${entry.file}`);

  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  if (seenHashes.has(hash)) throw new Error(`Duplicate screenshot hash detected: ${entry.file}`);
  seenHashes.add(hash);

  if (entry.capture_mode === "manual_gpu_required" && hash !== entry.sha256) {
    throw new Error(`Committed manual_gpu_required hash mismatch for ${entry.file}`);
  }

  const png = PNG.sync.read(bytes);
  if (png.width !== entry.width || png.height !== entry.height) {
    throw new Error(`Dimension mismatch for ${entry.file}: got ${png.width}x${png.height}, expected ${entry.width}x${entry.height}`);
  }

  const fullVar = regionVariance(png, 0, 0, png.width, png.height);
  const cx = Math.floor(png.width * 0.2), cy = Math.floor(png.height * 0.2);
  const cw = Math.floor(png.width * 0.6), ch = Math.floor(png.height * 0.6);
  const centerVar = regionVariance(png, cx, cy, cw, ch);

  if (fullVar < 12 || centerVar < 12) {
    throw new Error(`Blank/low-variance capture detected in ${entry.file} (full=${fullVar.toFixed(2)}, center=${centerVar.toFixed(2)})`);
  }
}

if (diskFiles.size > 0) {
  throw new Error(`Orphaned undocumented screenshots in directory: ${[...diskFiles].join(", ")}`);
}

console.log(`Verified ${manifest.length} manifest entries with zero parity or variance violations.`);
