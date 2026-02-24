/**
 * Usage:
 *  - node --import tsx scripts/i18n-smoke.ts
 *
 * Validates that all locales have the exact same key tree as FR.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const baseDir = join(here, "..", "src", "i18n", "messages");
const locales = ["fr", "en", "de", "es"];

function readJson(locale: string) {
  const file = join(baseDir, `${locale}.json`);
  if (!fs.existsSync(file)) {
    console.error(`Missing locale file: ${file}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function flattenKeys(value: unknown, prefix = "", out = new Set<string>()) {
  if (Array.isArray(value)) {
    value.forEach((item, idx) => {
      flattenKeys(item, `${prefix}${prefix ? "." : ""}${idx}`, out);
    });
    return out;
  }
  if (value && typeof value === "object") {
    for (const [key, val] of Object.entries(value)) {
      const next = prefix ? `${prefix}.${key}` : key;
      flattenKeys(val, next, out);
    }
    return out;
  }
  if (prefix) out.add(prefix);
  return out;
}

const fr = readJson("fr");
const frKeys = flattenKeys(fr);
if (!frKeys.size) {
  console.error("FR locale is empty.");
  process.exit(1);
}

let hasMismatch = false;
for (const locale of locales) {
  if (locale === "fr") continue;
  const data = readJson(locale);
  const keys = flattenKeys(data);
  if (!keys.size) {
    console.error(`${locale} locale is empty.`);
    hasMismatch = true;
    continue;
  }
  const missing = [...frKeys].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !frKeys.has(k));
  if (missing.length || extra.length) {
    hasMismatch = true;
    console.error(`\n[${locale}] missing keys: ${missing.length}`);
    missing.slice(0, 30).forEach((k) => console.error(`  - ${k}`));
    if (missing.length > 30) console.error("  ...");
    console.error(`[${locale}] extra keys: ${extra.length}`);
    extra.slice(0, 30).forEach((k) => console.error(`  - ${k}`));
    if (extra.length > 30) console.error("  ...");
  }
}

if (hasMismatch) {
  process.exit(1);
}

console.log("i18n-smoke: ok");
