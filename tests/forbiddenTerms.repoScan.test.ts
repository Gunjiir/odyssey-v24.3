import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, extname } from "path";
import { FORBIDDEN_BRAND_TERMS, FORBIDDEN_HEALTH_TERMS } from "../src/domain/safety/forbiddenTerms.js";

const ROOTS = ["src", "web", "docs"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".json", ".md", ".txt"]);
const TERMS = [...FORBIDDEN_BRAND_TERMS, ...FORBIDDEN_HEALTH_TERMS].map((t) => t.toLowerCase());
const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  "dist",
  "build",
  "coverage",
  "out",
  ".git",
  ".turbo",
  ".cache"
]);

type Hit = { path: string; hits: string[] };

function walk(dir: string, hits: Hit[]) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, hits);
      continue;
    }
    if (!EXTENSIONS.has(extname(entry.name))) continue;
    const content = readFileSync(full, "utf8").toLowerCase();
    const found = TERMS.filter((term) => content.includes(term));
    if (found.length) {
      hits.push({ path: full, hits: Array.from(new Set(found)) });
    }
  }
}

describe("forbidden terms repo scan", () => {
  it("has no forbidden brand or health terms in repo files", () => {
    const hits: Hit[] = [];
    for (const root of ROOTS) {
      if (!statSync(root, { throwIfNoEntry: false })) continue;
      walk(root, hits);
    }
    if (hits.length) {
      const message = hits
        .map((hit) => `${hit.path}: ${hit.hits.join(", ")}`)
        .join("\n");
      expect(message).toBe("");
    }
    expect(hits.length).toBe(0);
  });
});
