/**
 * Usage:
 *  - node --import tsx scripts/seo-smoke.ts
 *
 * Checks that SEO keys exist in all locales and metadata hooks are present.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(process.cwd());
const MESSAGES_DIR = path.join(ROOT, "src", "i18n", "messages");
const LAYOUT_FILE = path.join(ROOT, "src", "app", "layout.tsx");
const SEO_FILE = path.join(ROOT, "src", "i18n", "seo.ts");
const SITEMAP_FILE = path.join(ROOT, "src", "app", "sitemap.xml", "route.ts");
const LOCALES = ["fr", "en", "de", "es"];

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function hasKey(obj: any, key: string) {
  return key.split(".").every((part) => {
    if (!obj || typeof obj !== "object" || !(part in obj)) return false;
    obj = obj[part];
    return true;
  });
}

async function main() {
  if (!fs.existsSync(SEO_FILE)) {
    console.error("Missing web/src/i18n/seo.ts");
    process.exit(1);
  }
  if (!fs.existsSync(LAYOUT_FILE)) {
    console.error("Missing layout.tsx");
    process.exit(1);
  }
  if (!fs.existsSync(SITEMAP_FILE)) {
    console.error("Missing localized sitemap.xml route");
    process.exit(1);
  }

  const layout = fs.readFileSync(LAYOUT_FILE, "utf8");
  if (!layout.includes("generateMetadata")) {
    console.error("generateMetadata() not found in layout");
    process.exit(1);
  }
  if (!/hrefLang/i.test(layout)) {
    console.error("hreflang not found in layout");
    process.exit(1);
  }

  const seoModule = await import(pathToFileURL(SEO_FILE).href);
  if (typeof seoModule.getSeo !== "function") {
    console.error("getSeo() not exported in seo.ts");
    process.exit(1);
  }

  for (const locale of LOCALES) {
    const file = path.join(MESSAGES_DIR, `${locale}.json`);
    if (!fs.existsSync(file)) {
      console.error(`Missing ${file}`);
      process.exit(1);
    }
    const data = readJson(file);
    if (!hasKey(data, "seo.title") || !hasKey(data, "seo.description")) {
      console.error(`Missing seo keys in ${locale}.json`);
      process.exit(1);
    }
    const seo = await seoModule.getSeo(locale);
    if (!seo?.title || !seo?.description) {
      console.error(`getSeo(${locale}) returned empty values`);
      process.exit(1);
    }
  }

  console.log("seo-smoke: ok");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
