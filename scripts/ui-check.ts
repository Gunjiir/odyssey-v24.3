import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";

const root = process.cwd();
const webDir = path.join(root, "web");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function fail(message: string): never {
  console.error(`ui:check: ${message}`);
  process.exit(1);
}

function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}
) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: isWin, ...opts });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`));
    });
  });
}

function findConfig(candidates: string[]) {
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function assertGlobalsImport() {
  const appLayout = path.join(webDir, "src", "app", "layout.tsx");
  const pagesApp = path.join(webDir, "src", "pages", "_app.tsx");
  if (existsSync(appLayout)) {
    const content = readFileSync(appLayout, "utf8");
    if (!/import\s+["']\.\/globals\.css["']/.test(content)) {
      fail("web/src/app/layout.tsx must import ./globals.css");
    }
    return;
  }
  if (existsSync(pagesApp)) {
    const content = readFileSync(pagesApp, "utf8");
    if (!/globals\.css/.test(content)) {
      fail("web/src/pages/_app.tsx must import globals.css");
    }
    return;
  }
  fail("No app/layout.tsx or pages/_app.tsx found in web/src");
}

function assertTailwindConfig() {
  const config = findConfig([
    path.join(webDir, "tailwind.config.js"),
    path.join(webDir, "tailwind.config.cjs"),
    path.join(webDir, "tailwind.config.mjs"),
    path.join(webDir, "tailwind.config.ts")
  ]);
  if (!config) fail("Tailwind config not found under web/");
  const content = readFileSync(config, "utf8");
  if (!content.includes("./src/**/*")) {
    fail("Tailwind content globs must include ./src/**/*");
  }
}

function assertPostCss() {
  const config = findConfig([
    path.join(webDir, "postcss.config.js"),
    path.join(webDir, "postcss.config.cjs"),
    path.join(webDir, "postcss.config.mjs"),
    path.join(webDir, "postcss.config.ts")
  ]);
  if (!config) fail("PostCSS config not found under web/");
  const content = readFileSync(config, "utf8");
  if (!content.includes("tailwindcss") || !content.includes("autoprefixer")) {
    fail("PostCSS config must include tailwindcss and autoprefixer");
  }
}

function collectCssFiles(dir: string, files: string[] = []) {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectCssFiles(full, files);
    } else if (entry.isFile() && entry.name.endsWith(".css")) {
      files.push(full);
    }
  }
  return files;
}

function isPortFree(port: number) {
  return new Promise<boolean>((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, "127.0.0.1");
  });
}

async function pickPort() {
  const preferred = Number(process.env.SMOKE_UI_PORT || 0);
  const candidates = [preferred, 3001, 3002, 3003, 3101, 3201].filter((p) => p > 0);
  for (const port of candidates) {
    if (await isPortFree(port)) return port;
  }
  return 3001;
}

async function main() {
  assertGlobalsImport();
  assertTailwindConfig();
  assertPostCss();

  await run(npmCmd, ["run", "build"], {
    cwd: webDir,
    env: { ...process.env, UI_CHECK: "1" }
  });

  const staticDir = path.join(webDir, ".next", "static");
  const cssFiles = collectCssFiles(staticDir);
  if (cssFiles.length === 0) fail("No CSS assets found in web/.next/static");
  const totalBytes = cssFiles.reduce((sum, file) => sum + statSync(file).size, 0);
  if (totalBytes < 20 * 1024) {
    fail(`CSS bundle too small: ${totalBytes} bytes (< 20KB)`);
  }

  const port = await pickPort();
  await run(npmCmd, ["run", "smoke:ui"], {
    env: { ...process.env, SMOKE_UI_PORT: String(port) }
  });
  console.log("ui:check: ok");
}

main().catch((err) => {
  console.error(err?.message || "ui:check: failed");
  process.exit(1);
});
