import { readFileSync } from "fs";
import { loadEnv, requireBaseUrl } from "./_env.js";

loadEnv();
const baseUrl = requireBaseUrl();

async function main() {
  try {
    const startRes = await fetch(`${baseUrl}/api/onboarding/start`, { method: "POST" });
    if (!startRes.ok) throw new Error(`start failed: ${startRes.status}`);
    const { sessionId } = await startRes.json();

    const events = JSON.parse(readFileSync("test-harness/fixtures/full_run_events.json", "utf8"));
    for (const ev of events) {
      const resp = await fetch(`${baseUrl}/api/onboarding/${sessionId}/event`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ev)
      });
      if (!resp.ok) throw new Error(`event failed: ${resp.status}`);
    }

    const summaryRes = await fetch(`${baseUrl}/api/onboarding/${sessionId}/summary`);
    if (!summaryRes.ok) throw new Error(`summary failed: ${summaryRes.status}`);
    const summary = await summaryRes.json();

    console.log("sessionId:", sessionId);
    console.log("aging_index:", summary.derived_profile_json?.aging_index);
    console.log("profil_emergent:", summary.derived_profile_json?.profil_emergent);
    console.log("variables:", summary.derived_profile_json?.counts);
  } catch (err) {
    console.error("onboarding_seed failed", err);
    process.exit(1);
  }
}

main();
