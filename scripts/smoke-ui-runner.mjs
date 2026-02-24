import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const webDir = path.join(root, "web");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function log(msg) {
  process.stdout.write(`${msg}\n`);
}

async function waitForServer(url, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { method: "GET" });
      if (res.status) return true;
    } catch {
      // ignore
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: isWin, ...opts });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`));
    });
  });
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.error("smoke:ui: refuse to run in production");
    process.exit(1);
  }

  const port = Number(process.env.SMOKE_UI_PORT ?? 3001);
  log(`smoke:ui: starting dev server on ${port}`);
  const dev = spawn(npmCmd, ["run", "dev", "--", "-p", String(port)], {
    cwd: webDir,
    stdio: "inherit",
    env: { ...process.env, NEXT_PUBLIC_API_BASE_URL: `http://localhost:${port}` },
    shell: isWin
  });

  const ready = await waitForServer(`http://localhost:${port}`);
  if (!ready) {
    dev.kill();
    throw new Error("smoke:ui: dev server did not start");
  }

  const hasPlaywright =
    existsSync(path.join(webDir, "playwright.config.ts")) ||
    existsSync(path.join(root, "playwright.config.ts"));
  const hasCypress =
    existsSync(path.join(webDir, "cypress.config.ts")) ||
    existsSync(path.join(root, "cypress.config.ts"));

  try {
    if (hasPlaywright) {
      log("smoke:ui: running playwright");
      await run(npmCmd, ["exec", "playwright", "test"], { cwd: webDir });
    } else if (hasCypress) {
      log("smoke:ui: running cypress");
      await run(npmCmd, ["exec", "cypress", "run"], { cwd: webDir });
    } else {
      log("smoke:ui: running fetch smoke");
      await run(npmCmd, ["exec", "tsx", "web/scripts/smoke-ui.ts"], {
        cwd: root,
        env: { ...process.env, NEXT_PUBLIC_API_BASE_URL: `http://localhost:${port}` }
      });
    }
  } finally {
    dev.kill();
  }
}

main().catch((err) => {
  console.error(err?.message || "smoke:ui: failed");
  process.exit(1);
});
