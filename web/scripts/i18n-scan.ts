import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const appRoot = fileURLToPath(new URL("../src/app", import.meta.url));
const targetDirs = ["(marketing)", "(auth)", "(app)", "(shop)", "form", "review", "status"];
const scanExts = new Set([".ts", ".tsx", ".js", ".jsx"]);
const accentRegex = /[\u00C0-\u017F]/;
const frenchWordRegex = /\b(le|la|les|une|un|des|vous|votre|vos|prix|commande|bibliotheque|telecharger|contact|retour|creer|livre|cahier|pack|connexion|inscription)\b/i;

function isLikelyCopy(text) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") || trimmed.startsWith(".") || trimmed.startsWith("#")) return false;
  if (trimmed.includes("://")) return false;
  if (!/\s/.test(trimmed) && (trimmed.includes(".") || trimmed.includes("/") || trimmed.includes("_"))) {
    return false;
  }
  return accentRegex.test(trimmed) || frenchWordRegex.test(trimmed);
}

async function collectFiles(dir, acc) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "api") continue;
      await collectFiles(full, acc);
      continue;
    }
    if (!scanExts.has(extname(entry.name))) continue;
    acc.push(full);
  }
}

export async function runI18nScan() {
  const roots = targetDirs.map((dir) => join(appRoot, dir));
  const files = [];
  for (const root of roots) {
    await collectFiles(root, files);
  }
  const matches = [];
  for (const file of files) {
    const content = await readFile(file, "utf8");
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const literalRegex = /(["'`])([^"'`]*?)\1/g;
      let match;
      while ((match = literalRegex.exec(line))) {
        const text = match[2] ?? "";
        if (isLikelyCopy(text)) {
          matches.push({ file, line: idx + 1, text: text.slice(0, 120) });
        }
      }
    });
  }
  if (matches.length) {
    console.error("i18n-scan: hardcoded copy detected");
    for (const item of matches.slice(0, 50)) {
      console.error(`- ${item.file}:${item.line} -> ${item.text}`);
    }
    if (matches.length > 50) {
      console.error(`... ${matches.length - 50} more`);
    }
    process.exit(1);
  }
  console.log("i18n-scan: ok");
}

const isMain = pathToFileURL(process.argv[1] ?? "").href === import.meta.url;
if (isMain) {
  runI18nScan().catch(() => {
    console.error("i18n-scan: failed");
    process.exit(1);
  });
}
