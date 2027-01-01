import { SPRITE_CATALOG, CATALOG_GROUPS, CATALOG_MODES } from "../site/src/catalog.js";
import { IMAGE_CATEGORIES, categorizeFileByRegex } from "../site/src/mixer.js";

const VALID_CATEGORIES = new Set(IMAGE_CATEGORIES.map(([label]) => label));
const seen = new Set();
let failures = 0;
function fail(message) {
  console.error("FAIL: " + message);
  failures++;
}

for (const entry of SPRITE_CATALOG) {
  const key = entry.base.toLowerCase();
  if (seen.has(key)) fail("duplicate catalog base: " + entry.base);
  seen.add(key);
  if (!CATALOG_GROUPS.includes(entry.group)) fail("invalid group for " + entry.base + ": " + entry.group);
  if (!CATALOG_MODES.includes(entry.mode)) fail("invalid mode for " + entry.base + ": " + entry.mode);
  if (!VALID_CATEGORIES.has(entry.category)) fail("invalid category for " + entry.base + ": " + entry.category);
  const fallback = categorizeFileByRegex(entry.base + ".png");
  if (fallback !== entry.category) fail("regex fallback mismatch for " + entry.base + ": catalog=" + entry.category + " regex=" + fallback);
}

if (failures) {
  console.error("catalog:verify failed with " + failures + " problem(s)");
  process.exit(1);
}
console.log("Verified " + SPRITE_CATALOG.length + " catalog entries: unique bases, valid groups/modes/categories, regex fallback agrees with catalog categories.");
