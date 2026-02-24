import { loadEnv, requireBaseUrl, requireDevSecretHeader } from "./_env.js";

loadEnv();
const baseUrl = requireBaseUrl();
const devHeaders = requireDevSecretHeader();

async function main() {
  try {
    const res = await fetch(`${baseUrl}/api/dev/health`, { headers: devHeaders });
    if (!res.ok) throw new Error(`health failed: ${res.status}`);
    const body = await res.json();
    console.log("health:", body);
    const strict = process.env.STRICT_SMOKE === "true";
    if (!body.ok) {
      console.warn("smoke warning: dependencies not fully available");
      if (strict) process.exit(1);
    }
  } catch (err) {
    console.error("smoke failed", err);
    process.exit(1);
  }
}

main();
