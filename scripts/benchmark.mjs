import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const marker = randomUUID();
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
  appendFileSync(
    join(context, "src/app.ts"),
    "\n// Cache experiment " + marker + "\n",
  );
  measure("Source-only change");
  const base = readFileSync(join(context, "Dockerfile"), "utf8").match(
    /^FROM (\S+) AS deps$/m,
  )?.[1];
  if (!base) throw new Error("Unable to identify dependency stage base image");
  docker(
    "run",
    "--rm",
    "--mount",
    "type=bind,src=" + context + ",dst=/work",
    "-w",
    "/work",
    base,
    "npm",
    "install",
    "--package-lock-only",
    "--save-exact",
    "--ignore-scripts",
    "is-number@7.0.0",
  );
  const manifestPath = join(context, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.description = "Temporary dependency experiment " + marker;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  measure("Manifest and lockfile change");
} finally {
  rmSync(context, { recursive: true, force: true });
}
