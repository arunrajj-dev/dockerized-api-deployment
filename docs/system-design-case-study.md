# Designing a Containerized Node.js API with Reliable CI/CD and Deployment

## Requirements and constraints

An engineer needs to run the same task service locally and in a small production-like environment. Clients create, list, read, patch and delete tasks with stable IDs. Records must survive process and container recreation. Operators need rapid readiness checks, bounded shutdown, traceable releases and a practical way to return to the previous application version. The design prioritizes reproducible packaging and isolated tests. It targets one host and one writable database.

## Local architecture

```mermaid
flowchart LR
  Client -->|Loopback port| API
  API -->|data bridge / db:5432| PostgreSQL
  PostgreSQL --> Volume[(pgdata)]
  Prometheus -->|edge bridge| API
```

Express validates input with Zod and repository methods use parameterized SQL through a pool. The schema enforces field constraints and a deterministic index supports recent-task listing. The published API port is loopback-only and PostgreSQL stays on the internal data bridge. A separate override enables host-based development. Configuration arrives through environment variables. Local deployments keep their passwords outside Git and supply only release version and revision at build time.

## Build and artifact lifecycle

```mermaid
flowchart LR
  Manifests[Manifests and lockfile] --> Deps[npm ci + cache mount]
  Deps --> Build[Compile source]
  Deps --> Prune[Prune development packages]
  Build --> Runtime[Digest-pinned distroless runtime]
  Prune --> Runtime
  Runtime --> Registry[Versioned image]
```

Manifest-first layers prevent source edits from invalidating dependency installation. BuildKit retains downloaded npm packages independently of the install layer. The runtime copies compiled files, production dependencies and the migrations. The process runs as a fixed non-root user with a read-only filesystem and capability restrictions. These reduce privileges and contents. Image updates, scans and threat modeling remain ongoing work.

## Startup, health and operational visibility

```mermaid
flowchart LR
  DB[Database ready] --> Migration[Transactional migration]
  Migration --> Listen[Listen on HTTP port]
  Listen --> Signal[SIGTERM or SIGINT]
  Signal --> Drain[Stop accepting and drain HTTP]
  Drain --> Pool[Close pool]
  Pool --> Exit[Exit]
  Signal --> Deadline[Deadline exits 1]
```

```mermaid
flowchart TD
  Request[Health request] --> Kind{Probe type}
  Kind -->|Liveness| Respond[Return 200]
  Kind -->|Readiness| Check{Schema query succeeds and accepting traffic?}
  Check -->|Yes| Respond
  Check -->|No| Fail[Return 503]
```

A failed migration exits before binding. A runtime database outage keeps process liveness intact. Readiness uses bounded acquisition and query times so outages do not hold probes indefinitely. Logs capture the generated request ID and fixed route template, while Prometheus exposes status classes, latency, active requests, database failure counts, uptime, process memory and event loop measurements. Metrics and build info require a production bearer token or are hidden when none is set. Readiness exposes a coarse status and the demo task endpoints need an authenticated proxy before public exposure.

## CI and release

```mermaid
flowchart LR
  Commit[Pull request or main push] --> Check[Types, lint and format]
  Check --> Test[Unit, PostgreSQL and host tests]
  Test --> Docker[Build and verify Docker images]
  Docker --> Result[CI status]
```

```mermaid
flowchart LR
  Tag[SemVer tag] --> CI[Reusable CI]
  CI --> Build[Build release image]
  Build --> Scan[Scan that image]
  Scan --> Publish[Push version and SHA tags]
  Publish --> Digest[Verify and record digest]
```

Repository checks run with read-only permissions. Package write permissions are scoped to the publish job on the tag event. Publication verifies tag version and ancestry before scanning and pushing. Base image and lockfile pins make rebuild inputs auditable. Provenance, target platforms and tool versions can change results across environments.

## Deployment and recovery

```mermaid
flowchart LR
  Digest[Pick approved digest] --> Pull[Pull image]
  Pull --> Compose[Replace API on same project]
  Compose --> Ready{Ready?}
  Ready -->|Yes| Smoke[Verify API and data]
  Ready -->|No| Investigate[Inspect events and logs]
```

```mermaid
flowchart LR
  A[Known-good version A] --> B[Deploy version B]
  B --> Failure[Unhealthy deployment]
  Failure --> Restore[Select prior artifact]
  Restore --> Verify[Check readiness and original row]
  Volume[(Retained volume)] --- A
  Volume --- Restore
```

Recovery keeps the database volume when replacing the API. Schema changes need a compatibility window and tested backups. A database host or disk loss requires a restored backup. Set RPO and RTO with the operator and measure realistic restores. Store logs and encrypted backups beyond the VM so a failed host does not remove the evidence and recovery data.

## Alternatives and scaling

| Approach                      | Benefit                                                       | Trade-off                                                                    |
| ----------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| A. Direct Node.js on a server | Simple process and filesystem access                          | Runtime dependencies and configuration can drift                             |
| B. Dockerized Node.js         | Portable artifact and consistent app dependencies             | Database, service wiring and persistent storage still need configuration     |
| C. Docker Compose             | Brings up services, networks and volumes together on one host | Host remains a failure domain and replacements can briefly interrupt traffic |
| D. Container orchestration    | Scheduling, rolling updates and multi-host recovery           | Requires platform operations and adds cost and complexity                    |

Compose meets the project's single-host goal with service DNS, readiness and durable storage. As traffic grows, measure pool saturation and latency, put stateless API replicas behind a reverse proxy and size the aggregate connection budget. Move PostgreSQL to managed infrastructure or add replication when recovery objectives require it. Migrate to orchestration when rollout or placement requirements justify multiple hosts. Future improvements include separate migration privileges, backup retention and restore monitoring, signed attestations, version-aware load balancing and role-based access.
