import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const LOCALES = ["fr", "en", "de", "es"] as const;
const MESSAGES_DIR = path.join(ROOT, "web", "src", "i18n", "messages");

type Locale = (typeof LOCALES)[number];

function readJson(filePath: string) {
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw);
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
      const nextPrefix = prefix ? `${prefix}.${key}` : key;
      flattenKeys(val, nextPrefix, out);
    }
    return out;
  }
  if (prefix) out.add(prefix);
  return out;
}

function compareKeys(base: Set<string>, other: Set<string>) {
  const missing = [...base].filter((k) => !other.has(k));
  const extra = [...other].filter((k) => !base.has(k));
  return { missing, extra };
}

function isNumericOnly(text: string) {
  return /^[\d\s.,€-]+$/.test(text);
}

function scanHardcodedStrings() {
  const targets = [
    path.join(ROOT, "web", "src", "app"),
    path.join(ROOT, "web", "src", "components")
  ];
  const files: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(tsx|jsx)$/.test(entry.name)) {
        files.push(full);
      }
    }
  }

  targets.forEach(walk);

  const issues: Array<{ file: string; line: number; text: string }> = [];
  const textNodeRegex = />[^<{][^<]{20,}</g;
  const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(["'])(.{20,}?)\2/g;

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    let match: RegExpExecArray | null;
    while ((match = textNodeRegex.exec(content))) {
      const raw = match[0];
      const text = raw.replace(/^>/, "").replace(/<$/, "").trim();
      if (!text || isNumericOnly(text)) continue;
      const before = content.slice(0, match.index);
      const line = before.split("\n").length;
      issues.push({ file, line, text });
    }

    const lines = content.split("\n");
    lines.forEach((line, idx) => {
      if (!line.includes("<")) return;
      let attrMatch: RegExpExecArray | null;
      while ((attrMatch = attrRegex.exec(line))) {
        const attr = attrMatch[1];
        const value = attrMatch[3].trim();
        if (!value || isNumericOnly(value)) continue;
        if (attr === "className" || attr === "aria-label" || attr.startsWith("data-")) continue;
        issues.push({ file, line: idx + 1, text: `${attr}="${value}"` });
      }
    });
  }

  return issues;
}

function main() {
  const localeMaps: Record<Locale, Set<string>> = {
    fr: new Set(),
    en: new Set(),
    de: new Set(),
    es: new Set()
  };

  for (const locale of LOCALES) {
    const filePath = path.join(MESSAGES_DIR, `${locale}.json`);
    if (!fs.existsSync(filePath)) {
      console.error(`Missing locale file: ${filePath}`);
      process.exit(1);
    }
    const json = readJson(filePath);
    localeMaps[locale] = flattenKeys(json);
  }

  const base = localeMaps.fr;
  const rows: Array<{ Language: string; Missing: number; Extra: number }> = [];
  let hasMismatch = false;

  for (const locale of LOCALES) {
    if (locale === "fr") continue;
    const { missing, extra } = compareKeys(base, localeMaps[locale]);
    rows.push({ Language: locale, Missing: missing.length, Extra: extra.length });
    if (missing.length || extra.length) {
      hasMismatch = true;
      console.log(`\n[${locale}] Missing keys (${missing.length}):`);
      missing.slice(0, 40).forEach((key) => console.log(`  - ${key}`));
      if (missing.length > 40) console.log("  ...");
      console.log(`\n[${locale}] Extra keys (${extra.length}):`);
      extra.slice(0, 40).forEach((key) => console.log(`  - ${key}`));
      if (extra.length > 40) console.log("  ...");
    }
  }

  console.table(rows);

  const hardcoded = scanHardcodedStrings();
  if (hardcoded.length) {
    console.log("\nHardcoded strings found:");
    hardcoded.slice(0, 80).forEach((item) => {
      console.log(`  ${item.file}:${item.line} -> ${item.text}`);
    });
    if (hardcoded.length > 80) {
      console.log("  ...");
    }
    process.exit(1);
  }

  if (hasMismatch) {
    process.exit(1);
  }

  console.log("✓ i18n integrity OK");
}

main();
