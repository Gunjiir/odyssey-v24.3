import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const pidFile = path.join(root, ".odyssey", "dev-pids.json");

function killPid(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {}
    }
  }
}

function main() {
  if (!fs.existsSync(pidFile)) {
    console.log("No dev processes recorded.");
    return;
  }
  const data = JSON.parse(fs.readFileSync(pidFile, "utf8"));
  killPid(data.webPid);
  killPid(data.workerPid);
  killPid(data.backendPid);
  if (data.redisPid) killPid(data.redisPid);
  if (data.redisContainer) {
    spawnSync("docker", ["rm", "-f", data.redisContainer], { stdio: "ignore" });
  }
  fs.unlinkSync(pidFile);
  console.log("Dev stack stopped.");
}

main();