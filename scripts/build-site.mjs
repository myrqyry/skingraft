import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const SITE_DIR = path.resolve("site");
const DIST_DIR = path.resolve("dist");
const DIST_SRC = path.join(DIST_DIR, "src");

fs.rmSync(DIST_DIR, { recursive: true, force: true });
fs.cpSync(SITE_DIR, DIST_DIR, { recursive: true });
fs.cpSync(path.join(SITE_DIR, "public/screenshots"), path.join(DIST_DIR, "screenshots"), { recursive: true });
fs.rmSync(path.join(DIST_DIR, "public"), { recursive: true, force: true });
fs.writeFileSync(path.join(DIST_DIR, ".nojekyll"), "");

// Compute deterministic content hash across index.html, styles.css, and src/*.js
const hash = crypto.createHash("sha256");
const srcFiles = fs.readdirSync(DIST_SRC).filter((f) => f.endsWith(".js")).sort();
const hashedInputs = [
  "index.html",
  "styles.css",
  ...srcFiles.map((f) => `src/${f}`),
];
for (const rel of hashedInputs) {
  hash.update(rel);
  hash.update("\0");
  hash.update(fs.readFileSync(path.join(DIST_DIR, rel)));
  hash.update("\0");
}
const version = hash.digest("hex").slice(0, 10);

// Stamp ?v=<version> on dist/index.html asset references
const indexPath = path.join(DIST_DIR, "index.html");
let indexHtml = fs.readFileSync(indexPath, "utf8");
indexHtml = indexHtml
  .replace(/href="\.\/styles\.css(?:\?v=[^"]*)?"/g, `href="./styles.css?v=${version}"`)
  .replace(/src="\.\/src\/main\.js(?:\?v=[^"]*)?"/g, `src="./src/main.js?v=${version}"`);
fs.writeFileSync(indexPath, indexHtml, "utf8");

// Stamp ?v=<version> on local relative ./module.js imports inside dist/src/*.js
for (const file of srcFiles) {
  const fp = path.join(DIST_SRC, file);
  const content = fs.readFileSync(fp, "utf8");
  const updated = content.replace(
    /((?:from|import)\s*["'])(\.\/[^"'?]+\.js)(?:\?v=[^"']*)?(["'])/g,
    `$1$2?v=${version}$3`
  );
  if (updated !== content) {
    fs.writeFileSync(fp, updated, "utf8");
  }
}

console.log(`Built dist/ with cache-busting version v=${version} (${srcFiles.length} src modules).`);
