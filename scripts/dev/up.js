import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";

console.log("dev:up starting");
process.on("uncaughtException", (err) => {
  console.error("dev:up uncaughtException:", err?.message ?? err);
  process.exit(1);
});
process.on("unhandledRejection", (err) => {
  console.error("dev:up unhandledRejection:", err?.message ?? err);
  process.exit(1);
});

const root = process.cwd();
const pidDir = path.join(root, ".odyssey");
const pidFile = path.join(pidDir, "dev-pids.json");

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
    const val = raw.replace(/^"|"$/g, "");
    env[key] = val;
  }
  return env;
}

function parseRedisUrl(url) {
  try {
    const u = new URL(url);
    return { host: u.hostname, port: Number(u.port || 6379) };
  } catch {
    return { host: "localhost", port: 6379 };
  }
}

function checkTcp(host, port, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok) => {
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

async function ensureRedis(env) {
  const redisUrl = env.REDIS_URL || "redis://localhost:6379";
  const { host, port } = parseRedisUrl(redisUrl);
  const ok = await checkTcp(host, port);
  if (ok) return { redisUrl, started: false };

  const localRedisCandidates = [];
  if (env.REDIS_BIN || env.REDIS_SERVER_PATH) {
    localRedisCandidates.push(env.REDIS_BIN || env.REDIS_SERVER_PATH);
  }
  const bundledRedis =
    process.platform === "win32"
      ? path.join(root, "redis", "redis-server.exe")
      : path.join(root, "redis", "redis-server");
  localRedisCandidates.push(bundledRedis);

  const localRedisBin = localRedisCandidates.find((p) => p && fs.existsSync(p));
  if (localRedisBin) {
    const child = spawn(localRedisBin, ["--port", String(port)], {
      cwd: root,
      detached: true,
      stdio: "ignore"
    });
    child.unref();
    await new Promise((r) => setTimeout(r, 800));
    const okAfter = await checkTcp(host, port);
    if (okAfter) {
      return { redisUrl, started: true, redisPid: child.pid };
    }
    return { redisUrl, started: true, redisPid: child.pid };
  }

  const docker = spawnSync("docker", ["--version"], { stdio: "ignore" });
  if (docker.status === 0) {
    const name = "odyssey-redis";
    spawnSync("docker", ["start", name], { stdio: "ignore" });
    const run = spawnSync(
      "docker",
      ["run", "-d", "--name", name, "-p", `${port}:6379`, "redis:7"],
      { stdio: "ignore" }
    );
    if (run.status === 0) {
      await new Promise((r) => setTimeout(r, 1200));
      return { redisUrl, started: true, redisContainer: name };
    }
  }

  console.warn(`Redis not reachable on ${host}:${port}. Start Redis or set REDIS_URL.`);
  return { redisUrl, started: false };
}

function spawnProcess(command, args, opts) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      ...opts,
      stdio: opts.stdio ?? "ignore",
      detached: true
    });

    let settled = false;
    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const finishOk = async () => {
      if (settled) return;
      try {
        await new Promise((r) => setTimeout(r, 200));
        process.kill(child.pid, 0);
        child.unref();
        settled = true;
        resolve(child.pid);
      } catch (err) {
        finishErr(err);
      }
    };

    child.once("spawn", finishOk);
    child.once("error", finishErr);
  });
}

async function main() {
  if (!fs.existsSync(pidDir)) fs.mkdirSync(pidDir, { recursive: true });
  const envFile = parseEnvFile(path.join(root, ".env"));
  const redisInfo = await ensureRedis(envFile);

  const backendPort = Number(process.env.BACKEND_PORT || envFile.BACKEND_PORT || 3001);
  const backendEnv = {
    ...process.env,
    ...envFile,
    REDIS_URL: envFile.REDIS_URL || redisInfo.redisUrl,
    PORT: String(backendPort),
    APP_BASE_URL: envFile.APP_BASE_URL || `http://localhost:${backendPort}`,
    PUBLIC_BASE_URL: envFile.PUBLIC_BASE_URL || `http://localhost:${backendPort}`
  };

  const workerEnv = {
    ...process.env,
    ...envFile,
    REDIS_URL: envFile.REDIS_URL || redisInfo.redisUrl
  };

  const nodeCmd = process.execPath;
  const npmCmd = "npm";

  const backendOut = fs.openSync(path.join(pidDir, "backend.out.log"), "a");
  const backendErr = fs.openSync(path.join(pidDir, "backend.err.log"), "a");
  const workerOut = fs.openSync(path.join(pidDir, "worker.out.log"), "a");
  const workerErr = fs.openSync(path.join(pidDir, "worker.err.log"), "a");
  const webOut = fs.openSync(path.join(pidDir, "web.out.log"), "a");
  const webErr = fs.openSync(path.join(pidDir, "web.err.log"), "a");

  const backendPid = await spawnProcess(
    nodeCmd,
    ["--import", "tsx", "src/api/server.ts"],
    { cwd: root, env: backendEnv, stdio: ["ignore", backendOut, backendErr] }
  );

  const workerPid = await spawnProcess(
    nodeCmd,
    ["--import", "tsx", "src/orchestration/worker/index.ts"],
    { cwd: root, env: workerEnv, stdio: ["ignore", workerOut, workerErr] }
  );

  const webPid = await spawnProcess(npmCmd, ["run", "dev"], {
    cwd: path.join(root, "web"),
    env: {
      ...process.env,
      ...envFile,
      BACKEND_API_BASE_URL: envFile.BACKEND_API_BASE_URL || "http://localhost:3001"
    },
    stdio: ["ignore", webOut, webErr],
    shell: process.platform === "win32"
  });

  fs.writeFileSync(
    pidFile,
    JSON.stringify({ backendPid, workerPid, webPid, ...redisInfo }, null, 2)
  );

  console.log("\nODYSSEY dev stack up:");
  console.log(`- Web: http://localhost:3000`);
  console.log(`- API: http://localhost:${backendPort}`);
  console.log(`- Health: http://localhost:${backendPort}/healthz`);
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
