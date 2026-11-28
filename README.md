# Dockerized Task API

A small TypeScript and Express 5 API that demonstrates how to package, test, publish and operate a PostgreSQL-backed service. The task resource gives you a way to verify that data survives container replacement and application rollback.

```mermaid
flowchart LR
    Client[Local client] -->|Loopback port| API[Node.js API]
    API -->|Compose data network| DB[(PostgreSQL)]
    DB --> Volume[(Named volume)]
    Prom[Optional Prometheus] -->|Compose edge network| API
```

## Quick start

Install Node.js using the version in `.nvmrc`, npm, Docker Engine or Docker Desktop with Linux containers, and Compose with `up --wait`. Start by copying `.env.example` to `.env` and setting a unique local `PGPASSWORD`. Keep `OPS_TOKEN` blank for the local Prometheus demonstration.

```sh
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:3000/health/ready
curl -fsS http://127.0.0.1:3000/api/info
curl -fsS http://127.0.0.1:3000/api/tasks -H 'Content-Type: application/json' -d '{"title":"Verify persistence"}'
docker compose logs api
docker compose down
```

The commands use a POSIX shell. On Windows, use Git Bash or invoke the equivalents with `curl.exe` and `npm.cmd` in PowerShell. Compose publishes only the API to loopback. The optional `--profile monitoring` adds Prometheus at `127.0.0.1:9090`.

### Run Node.js on the host

Use any reachable PostgreSQL 17 database dedicated to this project. If you only need PostgreSQL from Docker, apply the host-development override. Set `PGPORT=55432` in `.env` for that override, or set connection variables for your existing database. Use a disposable database for integration tests.

```sh
docker compose -f compose.yaml -f compose.dev.yaml up -d --wait db
npm ci
npm run build
npm run migrate
npm start
```

The API applies the idempotent startup migration and exits with a failure status if it cannot prepare the schema. The standalone migration command provides the same operation for host runs. Start-up migration needs DDL privileges. A larger deployment should move migrations to a separately privileged job.

## HTTP API

| Method | Path                           | Behavior                                                                    |
| ------ | ------------------------------ | --------------------------------------------------------------------------- |
| GET    | `/health/live`                 | Process responds even during a database outage                              |
| GET    | `/health/ready`                | 503 during draining or when the task table cannot be queried                |
| GET    | `/api/tasks?limit=50&offset=0` | List tasks newest first, maximum 100 per page                               |
| GET    | `/api/tasks/:id`               | Read a task by UUID                                                         |
| POST   | `/api/tasks`                   | Create a task with a title and optional description and status, returns 201 |
| PATCH  | `/api/tasks/:id`               | Update supplied fields, accepting null to clear the description             |
| DELETE | `/api/tasks/:id`               | Delete a task, returns 204                                                  |
| GET    | `/api/info`                    | Build version and revision                                                  |
| GET    | `/metrics`                     | Prometheus metrics                                                          |

Statuses are `pending`, `in_progress` and `completed`. Requests with invalid input return 400, oversized JSON returns 413 and missing tasks return 404. Errors include an application code and request ID. Pino writes JSON with request ID, route template, status, duration and version. The API records fixed error codes and logs lifecycle events without printing task bodies or credentials.

## Configuration

| Variables                     | Use                                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `PGPASSWORD`                  | Required runtime database credential                                                                              |
| `PGHOST`, `PGPORT`            | Host defaults to `127.0.0.1:5432`. Compose uses `db:5432`                                                         |
| `PGUSER`, `PGDATABASE`        | Both default to `tasks`                                                                                           |
| `NODE_ENV`                    | `development`, `test` or `production`                                                                             |
| `PORT` / `API_PORT`           | Internal Node.js listen port / Compose host binding. Both default to 3000                                         |
| `HOST_PGPORT`                 | Host-development override binding, defaults to 55432                                                              |
| `OPS_TOKEN`                   | Minimum 24 characters. Production returns 404 for info and metrics if absent and requires a bearer token when set |
| `LOG_LEVEL`, `SHUTDOWN_MS`    | Log level and shutdown deadline. Defaults are `info` and 10000 ms                                                 |
| `APP_VERSION`, `APP_REVISION` | Build metadata set through Docker arguments                                                                       |
| `API_IMAGE`                   | Prebuilt image reference for production Compose                                                                   |

## Build, test and deploy

The multi-stage Dockerfile installs locked dependencies, compiles TypeScript and copies only the runtime application, migration and probe into a digest-pinned distroless Node.js 26 image. BuildKit keeps dependency layers reusable across source edits. The production image runs as UID `65532` and uses a Node-based readiness probe. Compose keeps PostgreSQL on an internal network with a named volume and applies API CPU, memory, process and capability limits.

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
node --env-file=.env node_modules/vitest/vitest.mjs run tests/integration
docker build -t task-api:local .
node tests/container/verify.mjs task-api:local
node scripts/local.mjs deploy taskapi-local .env task-api:local
```

The CI workflow runs checks on pull requests and pushes to `main`. A matching SemVer tag on `main` runs CI again, scans the image, publishes to GHCR and reports the digest. Use a previous known-good image digest to roll back and keep the same Compose project and database volume. See the [operations guide](docs/operations.md) for exact release, backup, restore and rollback commands.

Use a reverse proxy with TLS and task-route access controls for remote use. The example has no task authentication, high availability or automated database migration rollback. A single Compose host can briefly lose service while replacing its API container.

## Learn and verify

- [Docker labs](docs/docker-labs.md) covers the basic Dockerfile, build context, layers, networking, named volumes and cache measurements.
- [Operations guide](docs/operations.md) covers monitoring, credentials, GHCR, deployment and rollback.
- [Troubleshooting exercises](docs/troubleshooting.md) covers 12 isolated failure drills.
- [Verification record](docs/verification.md) records executed checks and outcomes.
- [System design case study](docs/system-design-case-study.md) and [interview questions](docs/interview-questions.md) cover design decisions and trade-offs.
