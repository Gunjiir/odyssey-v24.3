import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import net from "node:net";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
const scripts = pkg.scripts ?? {};
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function log(msg) {
  process.stdout.write(`${msg}\n`);
}

async function runNpm(script, opts = {}) {
  if (!scripts[script]) {
    log(`odyssey:check: skip ${script} (missing)`);
    return;
  }
  await new Promise((resolve, reject) => {
    const child = spawn(npmCmd, ["run", script], {
      stdio: "inherit",
      shell: isWin,
      ...opts
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`odyssey:check: ${script} failed (${code})`));
    });
  });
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

async function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(800, () => done(false));
  });
}

async function isPortFree(port) {
  const v4 = await canConnect("127.0.0.1", port);
  if (v4) return false;
  const v6 = await canConnect("::1", port);
  return !v6;
}

async function pickPort(startPort) {
  let port = startPort;
  for (let i = 0; i < 10; i += 1) {
    if (await isPortFree(port)) return port;
    port += 1;
  }
  return startPort;
}

async function main() {
  log("odyssey:check: build");
  await runNpm("build");

  log("odyssey:check: lint");
  await runNpm("lint");

  if (scripts.test) {
    log("odyssey:check: test");
    await new Promise((resolve, reject) => {
      const child = spawn(isWin ? "npx.cmd" : "npx", ["vitest", "run"], {
        stdio: "inherit",
        shell: isWin
      });
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`odyssey:check: test failed (${code})`));
      });
    });
  } else {
    log("odyssey:check: skip test (missing)");
  }

  const requestedPort = Number(process.env.ODYSSEY_CHECK_PORT ?? process.env.PORT ?? 3000);
  const port = await pickPort(requestedPort);
  const baseUrl = process.env.API_BASE_URL ?? `http://localhost:${port}`;
  log(`odyssey:check: using port ${port}`);

  if (!process.env.DATABASE_URL || !process.env.REDIS_URL) {
    throw new Error("odyssey:check: DATABASE_URL and REDIS_URL are required");
  }

  log("odyssey:check: start api server");
  const dev = spawn("node", ["--import", "tsx", "src/api/server.ts"], {
    stdio: "inherit",
    shell: isWin,
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV ?? "development",
      FLOW_TEST_MODE: process.env.FLOW_TEST_MODE ?? "true",
      CLAIM_SESSION_SECRET: process.env.CLAIM_SESSION_SECRET ?? "odyssey-dev-secret",
      PORT: String(port)
    }
  });

  const ready = await waitForServer(`${baseUrl}/healthz`);
  if (!ready) {
    dev.kill();
    throw new Error("odyssey:check: api server did not start");
  }

  try {
    log("odyssey:check: smoke:claim");
    await new Promise((resolve, reject) => {
      const child = spawn("node", ["--import", "tsx", "scripts/smoke-claim.ts"], {
        stdio: "inherit",
        shell: isWin,
        env: {
          ...process.env,
          API_BASE_URL: baseUrl,
          CLAIM_SESSION_SECRET: process.env.CLAIM_SESSION_SECRET ?? "odyssey-dev-secret"
        }
      });
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`odyssey:check: smoke:claim failed (${code})`));
      });
    });

    log("odyssey:check: smoke:download");
    await new Promise((resolve, reject) => {
      const child = spawn("node", ["--import", "tsx", "scripts/smoke-download.ts"], {
        stdio: "inherit",
        shell: isWin,
        env: {
          ...process.env,
          API_BASE_URL: baseUrl,
          CLAIM_SESSION_SECRET: process.env.CLAIM_SESSION_SECRET ?? "odyssey-dev-secret"
        }
      });
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`odyssey:check: smoke:download failed (${code})`));
      });
    });

    if (process.env.RUN_SMOKE_UI === "1") {
      log("odyssey:check: smoke:ui");
      await runNpm("smoke:ui");
    } else {
      log("odyssey:check: skip smoke:ui (set RUN_SMOKE_UI=1 to enable)");
    }
  } finally {
    dev.kill();
  }
}

main().catch((err) => {
  console.error(err?.message || "odyssey:check: failed");
  process.exit(1);
});
