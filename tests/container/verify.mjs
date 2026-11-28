import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const image = process.argv[2] ?? "task-api:verify";
const prior = process.argv[3] ?? image;
const project = "taskapi-dev-check-" + randomBytes(4).toString("hex");
const env = {
  ...process.env,
  PGPASSWORD: randomBytes(20).toString("hex"),
  OPS_TOKEN: randomBytes(24).toString("hex"),
  API_PORT: "0",
  API_IMAGE: image,
};
function docker(args, options = {}) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    env,
    ...options,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, (result.stdout ?? "") + (result.stderr ?? ""));
  return result.stdout.trim();
}
const compose = (...args) =>
  docker(["compose", "-p", project, "-f", "compose.prod.yaml", ...args]);
function deploy(command, selected) {
  const result = spawnSync(
    process.execPath,
    ["scripts/local.mjs", command, project, ".env.example", selected],
    { env, encoding: "utf8" },
  );
  assert.equal(result.status, 0, (result.stdout ?? "") + (result.stderr ?? ""));
}
const api = async (route, options = {}) => {
  const port = compose("port", "api", "3000").split(":").at(-1);
  return fetch("http://127.0.0.1:" + port + route, {
    signal: AbortSignal.timeout(5000),
    ...options,
  });
};
const bad = project + ":broken";

try {
  const config = JSON.parse(
    docker(["image", "inspect", "--format", "{{json .Config}}", image]),
  );
  assert.equal(config.User, "65532:65532");
  assert.equal(config.StopSignal, "SIGTERM");
  assert.ok(
    config.Healthcheck && config.Labels["org.opencontainers.image.revision"],
  );
  docker([
    "run",
    "--rm",
    "--entrypoint",
    "/nodejs/bin/node",
    image,
    "-e",
    'if (process.getuid() !== 65532 || ["/bin/sh","/usr/local/lib/node_modules/npm","src","node_modules/typescript","node_modules/vitest"].some(p=>require("node:fs").existsSync(p))) process.exit(1)',
  ]);
  deploy("deploy", prior);
  assert.equal((await api("/health/live")).status, 200);
  assert.equal((await api("/health/ready")).status, 200);
  assert.equal((await api("/metrics")).status, 401);
  const created = await api("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Persists through rollback" }),
  });
  assert.equal(created.status, 201);
  const path = created.headers.get("location");
  assert.ok(path);
  deploy("deploy", image);
  const auth = { headers: { authorization: "Bearer " + env.OPS_TOKEN } };
  const info = await (await api("/api/info", auth)).json();
  assert.equal(
    info.revision,
    config.Labels["org.opencontainers.image.revision"],
  );
  assert.match(
    await (await api("/metrics", auth)).text(),
    /api_request_duration_seconds/,
  );
  compose("stop", "db");
  assert.equal((await api("/health/live")).status, 200);
  assert.equal((await api("/health/ready")).status, 503);
  compose(
    "up",
    "-d",
    "--wait",
    "--force-recreate",
    "--wait-timeout",
    "90",
    "db",
    "api",
  );
  assert.equal((await api(path)).status, 200);

  const badSource =
    "FROM " +
    image +
    '\nHEALTHCHECK --interval=1s --timeout=1s --start-period=0s --retries=2 CMD ["/nodejs/bin/node","-e","process.exit(1)"]\n';
  docker(["build", "-t", bad, "-"], { input: badSource });
  const failed = spawnSync(
    process.execPath,
    ["scripts/local.mjs", "deploy", project, ".env.example", bad],
    { env, encoding: "utf8" },
  );
  assert.equal(failed.status, 1);
  assert.match(failed.stdout + failed.stderr, /unhealthy/i);
  deploy("rollback", prior);
  assert.equal((await api("/health/ready")).status, 200);
  assert.equal((await api(path)).status, 200);
  const id = compose("ps", "-q", "api");
  const runtime = JSON.parse(
    docker(["inspect", "--format", "{{json .HostConfig}}", id]),
  );
  assert.ok(
    runtime.ReadonlyRootfs && runtime.Memory > 0 && runtime.NanoCpus > 0,
  );
  assert.ok(runtime.CapDrop.includes("ALL"));
  compose("stop", "api");
  assert.equal(docker(["inspect", "--format", "{{.State.ExitCode}}", id]), "0");
  const logs = docker(["logs", id]);
  assert.match(logs, /"msg":"shutdown completed"/);
  assert.match(logs, /"requestId":/);
  console.log(
    "Container verification passed: identity, metadata, health, persistence, rollback, metrics, shutdown and logs.",
  );
} finally {
  compose("down", "--volumes", "--remove-orphans");
  spawnSync("docker", ["image", "rm", bad], { stdio: "ignore" });
}
