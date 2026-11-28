import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const context = mkdtempSync(join(tmpdir(), "task-api-cache-"));
const docker = (...args) => {
  const command = spawnSync("docker", args, { cwd: context, stdio: "inherit" });
  if (command.error) throw command.error;
  if (command.status !== 0)
    throw new Error("Docker command failed: " + args[0]);
};
const measure = (label, ...args) => {
  const start = performance.now();
  docker("build", "--progress=plain", ...args, ".");
  console.log(
    label + ": " + ((performance.now() - start) / 1000).toFixed(2) + " s",
  );
};
try {
  for (const entry of [
    "Dockerfile",
    ".dockerignore",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "tsconfig.build.json",
    "src",
    "database",
    "docker",
  ]) {
    cpSync(entry, join(context, entry), { recursive: true });
  }
  measure("Uncached layers (npm download cache may be warm)", "--no-cache");
  measure("Unchanged rebuild");
  appendFileSync(join(context, "src/app.ts"), "\n// Cache experiment\n");
  measure("Source-only change");
  docker(
    "run",
    "--rm",
    "--mount",
    "type=bind,src=" + context + ",dst=/work",
    "-w",
    "/work",
    "node:26.13.1-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9",
    "npm",
    "install",
    "--package-lock-only",
    "--save-exact",
    "--ignore-scripts",
    "is-number@7.0.0",
  );
  measure("Manifest and lockfile change");
} finally {
  rmSync(context, { recursive: true, force: true });
}
