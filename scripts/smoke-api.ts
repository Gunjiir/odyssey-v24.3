const base = process.env.API_BASE_URL || `http://localhost:${process.env.PORT ?? 3000}`;

async function main() {
  console.log("smoke-api: start");
  const res = await fetch(`${base}/healthz`);
  if (!res.ok) {
    console.error(`healthz failed: ${res.status}`);
    process.exit(1);
  }
  console.log("smoke-api: ok");
}

main().catch((err) => {
  console.error("smoke-api: error");
  process.exit(1);
});
