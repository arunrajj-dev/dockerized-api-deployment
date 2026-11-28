import { spawnSync } from "node:child_process";

const [command, project, envFile, argument] = process.argv.slice(2);
if (!project || !/^[a-z0-9][a-z0-9_-]*$/.test(project) || !envFile) {
  throw new Error(
    "Usage: node scripts/local.mjs <deploy|rollback|backup|restore|reset> <project> <env-file> [image|dump]",
  );
}
const stack = (file, args, options = {}) => {
  const result = spawnSync(
    "docker",
    [
      "compose",
      "--project-name",
      project,
      "--env-file",
      envFile,
      "-f",
      file,
      ...args,
    ],
    { stdio: "inherit", ...options },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error("Compose command failed: " + args[0]);
};
if (command === "deploy" || command === "rollback") {
  if (
    !argument ||
    !/(@sha256:[a-f0-9]{64}|:[a-zA-Z0-9_][a-zA-Z0-9_.-]*)$/.test(argument) ||
    argument.endsWith(":latest")
  ) {
    throw new Error("Provide an explicit version tag or image digest");
  }
  stack("compose.prod.yaml", ["up", "-d", "--wait", "--wait-timeout", "120"], {
    env: { ...process.env, API_IMAGE: argument },
  });
} else if (command === "backup" || command === "restore") {
  if (!argument) throw new Error("Provide a dump file path");
  if (command === "restore" && !project.startsWith("taskapi-dev-")) {
    throw new Error("Restore requires a dedicated taskapi-dev-* project");
  }
  const { openSync, closeSync } = await import("node:fs");
  const fd = openSync(argument, command === "backup" ? "wx" : "r");
  try {
    const dbTool =
      command === "backup"
        ? ["pg_dump", "-U", "tasks", "-d", "tasks", "-Fc"]
        : [
            "pg_restore",
            "-U",
            "tasks",
            "-d",
            "tasks",
            "--single-transaction",
            "--exit-on-error",
          ];
    stack("compose.yaml", ["exec", "-T", "db", ...dbTool], {
      stdio:
        command === "backup"
          ? ["ignore", fd, "inherit"]
          : [fd, "inherit", "inherit"],
    });
  } finally {
    closeSync(fd);
  }
} else if (
  command === "reset" &&
  project.startsWith("taskapi-dev-") &&
  argument === "--delete-dev-data"
) {
  stack("compose.yaml", ["down", "--volumes"]);
} else {
  throw new Error("Unknown command or missing explicit development reset flag");
}
