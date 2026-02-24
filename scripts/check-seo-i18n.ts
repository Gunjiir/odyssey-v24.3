import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const LOCALES = ["fr", "en", "de", "es"] as const;
type Locale = (typeof LOCALES)[number];

const BASE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const WEB_DIR = path.join(ROOT, "web");
const APP_DIR = path.join(WEB_DIR, "src", "app");
const SEO_FILE = path.join(WEB_DIR, "src", "i18n", "seo.ts");
const LOCALE_FILE = path.join(WEB_DIR, "src", "i18n", "locale.ts");
const LAYOUT_FILE = path.join(APP_DIR, "layout.tsx");
const SITEMAP_FILE = path.join(APP_DIR, "sitemap.xml", "route.ts");

const FORBIDDEN_BRANDS = ["pixar", "ghibli", "disney"];

type SeoEntry = { title: string; description: string };

async function loadSeoHelper(): Promise<((locale: Locale) => SeoEntry) | null> {
  if (!fs.existsSync(SEO_FILE)) return null;
  const mod = await import(pathToFileURL(SEO_FILE).href);
  if (typeof mod.getSeo !== "function") {
    return null;
  }
  return mod.getSeo as (locale: Locale) => SeoEntry;
}

async function loadLocalesFromModule(): Promise<Locale[] | null> {
  if (!fs.existsSync(LOCALE_FILE)) return null;
  const mod = await import(pathToFileURL(LOCALE_FILE).href);
  if (!Array.isArray(mod.LOCALES)) return null;
  return mod.LOCALES as Locale[];
}

function ensureMetadataGenerator() {
  if (!fs.existsSync(LAYOUT_FILE)) {
    console.error("Missing layout.tsx");
    process.exit(1);
  }
  const content = fs.readFileSync(LAYOUT_FILE, "utf8");
  if (!content.includes("generateMetadata") && !content.includes("metadata")) {
    console.error("Missing localized metadata generator");
    process.exit(1);
  }
}

function validateHreflang() {
  if (!fs.existsSync(LAYOUT_FILE)) {
    console.error("Missing layout.tsx");
    process.exit(1);
  }
  const content = fs.readFileSync(LAYOUT_FILE, "utf8");
  if (!/hrefLang/i.test(content)) {
    console.error("Missing hreflang tags in layout");
    process.exit(1);
  }
  if (content.includes("LOCALES")) {
    return;
  }
  for (const locale of LOCALES) {
    if (!content.includes(`\"${locale}\"`) && !content.includes(`'${locale}'`)) {
      console.error(`Missing hreflang target for locale: ${locale}`);
      process.exit(1);
    }
  }
}

async function validateSitemap() {
  if (!fs.existsSync(SITEMAP_FILE)) {
    console.error("Missing localized sitemap.xml route");
    process.exit(1);
  }
  const content = fs.readFileSync(SITEMAP_FILE, "utf8");
  if (content.includes("LOCALES") && content.includes("?lang=${")) {
    return;
  }
  for (const locale of LOCALES) {
    const token = `?lang=${locale}`;
    if (!content.includes(token)) {
      console.error(`Sitemap does not reference locale variant: ${token}`);
      process.exit(1);
    }
  }
}

function validateNoIndex() {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(APP_DIR);
  const hits: Array<{ file: string; line: number; text: string }> = [];
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    if (!/noindex|X-Robots-Tag/i.test(content)) continue;
    const lines = content.split("\n");
    lines.forEach((line, idx) => {
      if (!/noindex|X-Robots-Tag/i.test(line)) return;
      const allowed =
        /staging|preview|NODE_ENV|process\.env/i.test(line);
      if (!allowed) {
        hits.push({ file, line: idx + 1, text: line.trim() });
      }
    });
  }
  if (hits.length) {
    console.error("Found noindex/X-Robots-Tag usage without env guard:");
    hits.forEach((hit) => {
      console.error(`  ${hit.file}:${hit.line} -> ${hit.text}`);
    });
    process.exit(1);
  }
}

function lengthStatus(value: string, min: number, max: number) {
  if (value.length < min || value.length > max) return "warn";
  return "ok";
}

async function main() {
  const localesFromModule = await loadLocalesFromModule();
  if (localesFromModule) {
    for (const locale of LOCALES) {
      if (!localesFromModule.includes(locale)) {
        console.error(`Locale list missing: ${locale}`);
        process.exit(1);
      }
    }
  }

  ensureMetadataGenerator();
  validateHreflang();
  await validateSitemap();
  validateNoIndex();

  const getSeo = await loadSeoHelper();
  if (!getSeo) {
    console.error("Missing localized metadata generator");
    process.exit(1);
  }

  const rows: Array<{
    locale: string;
    title_ok: string;
    desc_ok: string;
    unique: string;
    brand_free: string;
  }> = [];

  const titles: string[] = [];
  const descriptions: string[] = [];

  for (const locale of LOCALES) {
    const seo = getSeo(locale);
    if (!seo?.title || !seo?.description) {
      console.error(`Missing SEO fields for locale ${locale}`);
      process.exit(1);
    }
    titles.push(seo.title);
    descriptions.push(seo.description);
    const brandFree =
      !FORBIDDEN_BRANDS.some((brand) => seo.title.toLowerCase().includes(brand)) &&
      !FORBIDDEN_BRANDS.some((brand) => seo.description.toLowerCase().includes(brand));
    rows.push({
      locale,
      title_ok: lengthStatus(seo.title, 30, 65),
      desc_ok: lengthStatus(seo.description, 70, 170),
      unique: "pending",
      brand_free: brandFree ? "ok" : "fail"
    });
  }

  const titlesUnique = new Set(titles).size > 1;
  const descriptionsUnique = new Set(descriptions).size > 1;
  const uniqueOk = titlesUnique || descriptionsUnique;

  rows.forEach((row) => {
    row.unique = uniqueOk ? "ok" : "fail";
  });

  console.table(rows);

  if (!uniqueOk) {
    console.error("Metadata is identical across locales.");
    process.exit(1);
  }

  if (rows.some((row) => row.brand_free === "fail")) {
    console.error("Forbidden brand terms found in metadata.");
    process.exit(1);
  }

  console.log(`Base URL: ${BASE_URL}`);
  console.log("✓ SEO i18n checks OK");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
