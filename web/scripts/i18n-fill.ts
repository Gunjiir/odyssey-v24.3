/**
 * Usage:
 *  - node --import tsx scripts/i18n-fill.ts
 *
 * Populates en/de/es from fr.json using a small translation map
 * and falls back to FR values when no translation exists.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd());
const MESSAGES_DIR = path.join(ROOT, "src", "i18n", "messages");
const LOCALES = ["fr", "en", "de", "es"] as const;
type Locale = (typeof LOCALES)[number];

const TRANSLATIONS: Record<Locale, Record<string, string>> = {
  fr: {},
  en: {
    "seo.title": "Odyssey — Personalized children’s stories",
    "seo.description":
      "Create a personalized story and activity book for your child. Instant PDF, no hidden fees, one-time payment."
  },
  de: {
    "seo.title": "Odyssey — Personalisierte Kindergeschichten",
    "seo.description":
      "Erstellen Sie eine personalisierte Geschichte und ein Aktivitätsheft für Ihr Kind. Sofort-PDF, keine versteckten Kosten, Einmalzahlung."
  },
  es: {
    "seo.title": "Odyssey — Historias infantiles personalizadas",
    "seo.description":
      "Crea una historia y un cuaderno de actividades personalizados para tu hijo. PDF inmediato, sin costes ocultos, pago único."
  }
};

const DEFAULT_SEO_FR = {
  title: "Odyssey — Histoires personnalisées pour enfants",
  description:
    "Créez une histoire et un cahier d’activités personnalisés pour votre enfant. PDF immédiat, aucun frais caché, paiement unique."
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath: string, data: unknown) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function sortKeys(value: any): any {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, any> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeys(value[key]);
    }
    return sorted;
  }
  return value;
}

function fillValue(
  base: any,
  target: any,
  locale: Locale,
  keyPath: string
): any {
  if (Array.isArray(base)) {
    const targetArray = Array.isArray(target) ? target : [];
    return base.map((item, idx) => fillValue(item, targetArray[idx], locale, `${keyPath}.${idx}`));
  }
  if (base && typeof base === "object") {
    const result: Record<string, any> = {};
    for (const key of Object.keys(base)) {
      const nextPath = keyPath ? `${keyPath}.${key}` : key;
      result[key] = fillValue(base[key], target ? target[key] : undefined, locale, nextPath);
    }
    return result;
  }
  if (typeof base === "string") {
    if (typeof target === "string" && target.trim().length > 0 && target !== base) {
      return target;
    }
    const translated = TRANSLATIONS[locale][keyPath];
    if (translated) return translated;
    return base;
  }
  if (target !== undefined) return target;
  return base;
}

function ensureSeo(base: Record<string, any>) {
  base.seo = base.seo ?? {};
  base.seo.title = base.seo.title ?? DEFAULT_SEO_FR.title;
  base.seo.description = base.seo.description ?? DEFAULT_SEO_FR.description;
}

function main() {
  const frPath = path.join(MESSAGES_DIR, "fr.json");
  if (!fs.existsSync(frPath)) {
    console.error(`Missing ${frPath}`);
    process.exit(1);
  }
  const fr = readJson(frPath);
  ensureSeo(fr);
  writeJson(frPath, sortKeys(fr));

  for (const locale of LOCALES) {
    if (locale === "fr") continue;
    const filePath = path.join(MESSAGES_DIR, `${locale}.json`);
    const existing = fs.existsSync(filePath) ? readJson(filePath) : {};
    const filled = fillValue(fr, existing, locale, "");
    writeJson(filePath, sortKeys(filled));
  }

  console.log("i18n:fill completed");
}

main();
