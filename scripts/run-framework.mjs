import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { readExecutionProfile } from "./execution-profile.mjs";

const [command, ...args] = process.argv.slice(2);
if (!["dev", "build"].includes(command)) throw new Error("Expected dev or build.");
// Serve the exact same HTML and asset versions in the Worker and the public preview.
const indexHtml = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const shellPath = new URL("../lib/shell.ts", import.meta.url);
const generatedShell = "// Generated from public/index.html by scripts/run-framework.mjs.\nexport const shell = " + JSON.stringify(indexHtml) + ";\n";
if (readFileSync(shellPath, "utf8") !== generatedShell) writeFileSync(shellPath, generatedShell);
const managedLinux = readExecutionProfile() === "managed-linux";

if (managedLinux && command === "build") {
  const result = spawnSync("bash", [
    fileURLToPath(new URL("./build-verified.sh", import.meta.url)), ...args,
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

// Import in this process so the preview owner retains its PID and signals.
const cli = new URL(managedLinux
  ? "../node_modules/vite/bin/vite.js"
  : "../node_modules/vinext/dist/cli.js", import.meta.url);
process.argv = [process.execPath, fileURLToPath(cli), command,
  ...(!managedLinux && command === "dev" ? ["--port", "5173"] : []), ...args];
await import(cli.href);
