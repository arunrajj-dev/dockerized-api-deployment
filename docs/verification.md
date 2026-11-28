# Verification record

## Local results

Executed on November 28, 2026 using Windows, Docker Desktop 4.60.1 with its Linux amd64 engine and Docker Compose 5.0.2. Host checks used Node.js 24.13.0. The runtime image reported Node.js 26.13.1.

| Check                                                             | Observed result                                                                                                                                                        |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lockfile install, TypeScript, ESLint, Prettier and compiled build | Passed                                                                                                                                                                 |
| Vitest unit suite                                                 | 8 passed                                                                                                                                                               |
| PostgreSQL integration suite                                      | 2 passed, covering repeated migrations, real CRUD and reads from a fresh pool                                                                                          |
| Compiled API on the host                                          | Started successfully and returned live, ready and build metadata                                                                                                       |
| Educational and production Dockerfile builds                      | Passed                                                                                                                                                                 |
| Production image                                                  | `task-api:runtime-b`, 63,613,655 bytes as reported by `docker image inspect`. Local image ID `sha256:728b8574231ec6a9d25f7767f1c47fe324b4f1a10793d9564e4b798c85eef381` |
| Container identity and contents                                   | UID/GID 65532, no shell, npm, TypeScript or Vitest, read-only root filesystem, dropped capabilities, CPU and memory limits                                             |
| Container network and readiness                                   | Compose reached PostgreSQL by service name. Stopping PostgreSQL returned ready 503 and live 200                                                                        |
| Persistence and rollback                                          | A created a task. B read it after both containers were recreated. An unhealthy deployment failed and rollback to A returned ready 200 and the original task            |
| Shutdown and logging                                              | Docker stop exited 0, with structured request logs and a completed shutdown event                                                                                      |
| Development Compose operations                                    | Backup restored the original task into a fresh database. The guarded reset removed that disposable project's volume                                                    |
| Monitoring                                                        | Prometheus 3.16.0 reported the API scrape target up                                                                                                                    |
| Registry workflow definitions                                     | Checked locally with actionlint                                                                                                                                        |
| Source secrets and app dependency advisories                      | Gitleaks reported zero leaks across the implementation commits and `npm audit --omit=dev` reported zero findings                                                       |

Automated checks are in `tests/unit`, `tests/integration`, `tests/container/verify.mjs` and the CI workflow. Backup, restore and the monitoring profile were rehearsed against disposable projects. The troubleshooting drills were exercised on disposable container names or projects, including port collisions, a memory-limit kill, permission errors and missing registry images.

## Cache measurements

One run of `node scripts/benchmark.mjs` against the distroless Dockerfile, with the base images already available and a potentially warm npm download cache.

| Scenario                     | Wall time |
| ---------------------------- | --------: |
| Uncached Docker layers       |   40.73 s |
| Unchanged rebuild            |    2.30 s |
| Unique source-only change    |    8.98 s |
| Manifest and lockfile change |   32.70 s |

Two builds on the same builder with unchanged inputs and `--provenance=false` produced image ID `sha256:551a7620d969468676b9c6f590398a0cfe580c8c49c8941e939f32fbedb9a9ff`. This measures a cached repeat on one builder. Independent builders and uncached builds can differ.

## Publication status

The first image candidate used Debian 12 Slim and bundled npm. The final candidate uses Debian 13 Distroless and excludes npm, reducing high and critical Trivy findings from 45 to 2. The remaining findings are CVE-2026-107494 and CVE-2026-124709 in Debian's `libssl3t64`. Trivy 0.76.2 reported both as high severity with no Debian fix listed for this image. OpenSSL's advisories classify the underlying QUIC issues as low severity. The release policy uses the scanner's high and critical gate. No version tag or registry artifact was created during local verification. [OpenSSL advisories](https://www.openssl-library.org/news/vulnerabilities-3.5/).
