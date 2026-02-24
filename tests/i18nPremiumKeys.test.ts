import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

function loadJson(filePath: string) {
  const raw = readFileSync(filePath, "utf8");
  return JSON.parse(raw) as Record<string, any>;
}

function getValue(obj: any, key: string) {
  return key.split(".").reduce((acc, part) => (acc && part in acc ? acc[part] : undefined), obj);
}

const root = path.resolve(process.cwd(), "web", "src", "i18n", "messages");
const locales = ["fr", "en", "es", "de"];

describe("i18n premium keys", () => {
  for (const locale of locales) {
    it(`has required keys in ${locale}`, () => {
      const messages = loadJson(path.join(root, `${locale}.json`));
      expect(getValue(messages, "landing.hero.h1")).toBeTruthy();
      expect(getValue(messages, "landing.hero.sub")).toBeTruthy();
      expect(getValue(messages, "landing.hero.cta")).toBeTruthy();
      expect(getValue(messages, "landing.hero.ctaAria")).toBeTruthy();
      expect(getValue(messages, "landing.hero.chip1")).toBeTruthy();
      expect(getValue(messages, "landing.hero.chip2")).toBeTruthy();
      expect(getValue(messages, "landing.hero.chip3")).toBeTruthy();
      expect(getValue(messages, "personalizeForm.progress.line")).toBeTruthy();
      expect(getValue(messages, "personalizeForm.preview.line")).toBeTruthy();
      expect(getValue(messages, "dashboard.trustBox.title")).toBeTruthy();
      expect(getValue(messages, "dashboard.actions.resetPassword")).toBeTruthy();
      expect(getValue(messages, "dashboard.downloads.unlimited")).toBeTruthy();
    });
  }
});
