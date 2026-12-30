import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { chromium } from "playwright";

const ROOT = path.resolve("site");
const SHOTS_DIR = path.join(ROOT, "public", "screenshots");
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let filePath = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath);
  if (urlPath.startsWith("/screenshots/")) {
    filePath = path.join(ROOT, "public", urlPath);
  }
  if (urlPath === "/screenshots/manifest.json" && !fs.existsSync(filePath)) {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end("[]");
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404); res.end("Not found"); return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;

let browser;
try {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  browser = await chromium.launch({ headless: true, executablePath });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, colorScheme: "dark" });
  const page = await ctx.newPage();

  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console.error: ${m.text()}`); });
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.url().endsWith("manifest.json")) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });

  await page.goto(`${baseUrl}/?frozen=1`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('html[data-showcase-ready="true"]', { timeout: 15000 });

  const shots = [
    {
      file: "hero-studio.png",
      title: "Interactive Gameplay & Circle Studio",
      caption: "Live 16:9 playfield rendering multiplicative combo colors, slider bodies, approach circle, and healthbar.",
      alt: "SkinGraft gameplay preview canvas alongside hitcircle configuration controls",
      route: "/?frozen=1",
      action: async () => {},
    },
    {
      file: "instafade-sheet.png",
      title: "Instafade Sprite Sheet (@2x)",
      caption: "Generated 256x256 hitcircles, 1.25x baked instafade default-1..9 digits, cursor, and lazer PP glyphs.",
      alt: "Sprite sheet grid showing @2x PNG assets generated in the browser",
      route: "/?frozen=1#sheet",
      action: async () => {
        await page.selectOption('.controls-host select', "instafade");
        await page.waitForSelector('html[data-showcase-ready="true"]', { timeout: 15000 });
        await page.click('.chip[data-preview="sheet"]');
        await page.waitForSelector('#spriteGrid img');
      },
    },
    {
      file: "ini-lazer-config.png",
      title: "skin.ini (v2.7) & osu!lazer skininfo.json",
      caption: "Synchronized osu!stable configuration and osu!lazer LegacySkin descriptor ready for .osk export.",
      alt: "Side-by-side skin.ini and skininfo.json configuration preview",
      route: "/?frozen=1#ini",
      action: async () => {
        await page.click('.chip[data-preview="ini"]');
        await page.waitForSelector('#iniPreview');
      },
    },
  ];

  const manifest = [];
  for (const s of shots) {
    await s.action();
    const outPath = path.join(SHOTS_DIR, s.file);
    await page.screenshot({ path: outPath, fullPage: false });
    const bytes = fs.readFileSync(outPath);
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      file: s.file,
      title: s.title,
      caption: s.caption,
      alt: s.alt,
      width: 2560,
      height: 1440,
      sha256,
      capture_mode: "ci_automated",
      command_or_route: s.route,
    });
  }

  if (errors.length) throw new Error(errors.join("\n"));
  fs.writeFileSync(path.join(SHOTS_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Captured ${manifest.length} screenshots cleanly.`);
} finally {
  if (browser) await browser.close();
  server.close();
}
