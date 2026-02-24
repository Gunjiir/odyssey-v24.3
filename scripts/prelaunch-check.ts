import { spawnSync } from "node:child_process";
import net from "node:net";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnv } from "./_env.js";

loadEnv();

type ScriptMap = Record<string, string>;

function fail(message: string) {
  console.error(`prelaunch:check failed: ${message}`);
  process.exit(1);
}

function readScripts(): ScriptMap {
  const pkgPath = resolve(process.cwd(), "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  return (pkg?.scripts ?? {}) as ScriptMap;
}

function readEnvExample() {
  const envPath = resolve(process.cwd(), ".env.example");
  if (!existsSync(envPath)) return {};
  const raw = readFileSync(envPath, "utf8");
  const values: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function applyEnvFallbacks() {
  const example = readEnvExample();
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL =
      example.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/id_odyssey";
  }
  if (!process.env.REDIS_URL) {
    process.env.REDIS_URL = example.REDIS_URL ?? "redis://localhost:6379";
  }
}

function run(script: string, extraArgs: string[] = []) {
  const extra = extraArgs.length ? ` ${extraArgs.join(" ")}` : "";
  const cmd = `npm run ${script}${extra}`;
  const result = spawnSync(cmd, {
    stdio: "inherit",
    shell: true
  });
  if (result.status !== 0) {
    fail(`${script} failed`);
  }
}

function runNodeScript(path: string, args: string[] = []) {
  const cmd = ["node", "--import", "tsx", path, ...args];
  const result = spawnSync(cmd.join(" "), { stdio: "inherit", shell: true });
  if (result.status !== 0) {
    fail(`${path} failed`);
  }
}

function requireScript(scripts: ScriptMap, name: string) {
  if (!scripts[name]) {
    fail(`missing npm script: ${name}`);
  }
}

function parseDatabaseUrl(raw?: string) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const port = Number(url.port || 5432);
    return {
      host: url.hostname,
      port,
      user: url.username || "postgres",
      password: url.password || "postgres",
      database: url.pathname.replace("/", "") || "postgres"
    };
  } catch {
    return null;
  }
}

function checkTcp(host: string, port: number, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.on("error", () => finish(false));
    socket.on("timeout", () => finish(false));
    socket.connect(port, host, () => finish(true));
  });
}

function originFromUrl(value?: string | null) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function checkSupportEmail() {
  const support = process.env.SUPPORT_EMAIL;
  if (process.env.NODE_ENV === "production") {
    if (!support || support.trim() === "" || support.trim() === "support@odyssey.example") {
      fail("SUPPORT_EMAIL must be set to a real address in production");
    }
  }
}

function checkCorsAllowlist() {
  if (process.env.NODE_ENV !== "production") return;
  const apiOrigin = originFromUrl(process.env.APP_BASE_URL);
  const siteOrigin = originFromUrl(process.env.SITE_URL ?? process.env.PUBLIC_BASE_URL);
  const crossOrigin = Boolean(apiOrigin && siteOrigin && apiOrigin !== siteOrigin);
  if (!crossOrigin) return;
  const allowed = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (allowed.length === 0) {
    fail("ALLOWED_ORIGINS is required for cross-origin production deploys");
  }
}

function checkSimLock() {
  if (process.env.NODE_ENV !== "production") return;
  if (process.env.ODYSSEY_ALLOW_SIM_IN_PROD === "true") {
    if (!process.env.ODYSSEY_SIM_PROD_SECRET) {
      fail("ODYSSEY_SIM_PROD_SECRET required when ODYSSEY_ALLOW_SIM_IN_PROD=true");
    }
  }
  const guardPath = resolve(process.cwd(), "src", "infra", "dev-guard.ts");
  if (existsSync(guardPath)) {
    const content = readFileSync(guardPath, "utf8");
    if (!content.includes("x-odyssey-dev-secret")) {
      fail("dev-guard.ts must enforce X-ODYSSEY-DEV-SECRET in production");
    }
  }
}

async function ensurePostgres() {
  const info = parseDatabaseUrl(process.env.DATABASE_URL);
  if (!info) {
    fail("DATABASE_URL is missing or invalid");
  }
  const { host, port, user, password, database } = info;
  const ok = await checkTcp(host, port);
  if (ok) return;

  const docker = spawnSync("docker", ["--version"], { stdio: "ignore" });
  if (docker.status === 0) {
    const name = "odyssey-postgres";
    spawnSync("docker", ["start", name], { stdio: "ignore" });
    const run = spawnSync(
      "docker",
      [
        "run",
        "-d",
        "--name",
        name,
        "-p",
        `${port}:5432`,
        "-e",
        `POSTGRES_USER=${user}`,
        "-e",
        `POSTGRES_PASSWORD=${password}`,
        "-e",
        `POSTGRES_DB=${database}`,
        "postgres:16"
      ],
      { stdio: "ignore" }
    );
    if (run.status === 0) {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  const okAfter = await checkTcp(host, port);
  if (!okAfter) {
    fail(`Postgres not reachable on ${host}:${port}. Start it or update DATABASE_URL.`);
  }
}

function runMigrations() {
  const result = spawnSync("npx prisma migrate deploy", {
    stdio: "inherit",
    shell: true
  });
  if (result.status !== 0) {
    fail("prisma migrate deploy failed");
  }
}

async function main() {
  applyEnvFallbacks();
  const scripts = readScripts();
  checkSupportEmail();
  checkCorsAllowlist();
  checkSimLock();
  runNodeScript("scripts/check-cookie-flags.ts");

  requireScript(scripts, "typecheck");
  run("typecheck");

  requireScript(scripts, "build");
  run("build");

  if (scripts.test) {
    const command = scripts.test;
    const args = command.includes("vitest") ? ["--", "--run"] : [];
    run("test", args);
  }

  process.env.SMOKE_INPROC = "true";
  await ensurePostgres();
  runMigrations();

  requireScript(scripts, "smoke:claim");
  run("smoke:claim");

  requireScript(scripts, "smoke:dashboard");
  run("smoke:dashboard");

  requireScript(scripts, "smoke:download");
  run("smoke:download");

  runNodeScript("scripts/monitoring-check.ts");

  if (scripts.lint) {
    run("lint");
  }

  console.log("prelaunch:check ok");
}

main().catch((err) => {
  fail(err?.message ?? String(err));
});
