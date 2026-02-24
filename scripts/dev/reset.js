import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import IORedis from "ioredis";

const root = process.cwd();

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  const env = {};
  for (const line of lines) {
    if (!line || line.trim().startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const raw = line.slice(idx + 1).trim();
    env[key] = raw.replace(/^"|"$/g, "");
  }
  return env;
}

async function main() {
  const envFile = parseEnvFile(path.join(root, ".env"));
  const args = ["prisma", "migrate", "reset", "--force", "--skip-seed", "--skip-generate"];
  const prisma =
    process.platform === "win32"
      ? spawnSync("cmd", ["/c", "npx", ...args], { cwd: root, stdio: "inherit" })
      : spawnSync("npx", args, { cwd: root, stdio: "inherit" });
  if (prisma.error) {
    console.error(prisma.error.message);
    process.exit(1);
  }
  if (prisma.status !== 0) {
    process.exit(prisma.status ?? 1);
  }

  const genArgs = ["prisma", "generate"];
  const generate =
    process.platform === "win32"
      ? spawnSync("cmd", ["/c", "npx", ...genArgs], { cwd: root, stdio: "inherit" })
      : spawnSync("npx", genArgs, { cwd: root, stdio: "inherit" });
  if (generate.error) {
    console.error(generate.error.message);
    process.exit(1);
  }
  if (generate.status !== 0) {
    process.exit(generate.status ?? 1);
  }

  const redisUrl = envFile.REDIS_URL || "redis://localhost:6379";
  try {
    const redis = new IORedis(redisUrl);
    await redis.flushdb();
    await redis.quit();
  } catch (err) {
    console.warn("Redis flush failed:", err?.message ?? err);
  }

  const storageDir = envFile.STORAGE_LOCAL_DIR || "./storage";
  const tmpDir = path.join(root, "tmp", "odyssey-artifacts");
  if (fs.existsSync(storageDir)) {
    fs.rmSync(storageDir, { recursive: true, force: true });
  }
  if (fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log("Dev reset complete.");
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
