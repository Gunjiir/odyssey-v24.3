import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { validateGenerationInput } from "../contract.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixturePath = path.join(__dirname, "generationInput.example.json");
const raw = readFileSync(fixturePath, "utf8");
const data = JSON.parse(raw);

try {
  validateGenerationInput(data);
  console.log("OK: GenerationInput fixture is valid");
  process.exit(0);
} catch (err) {
  console.error("FAILED: GenerationInput fixture invalid");
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
