# Dockerized API interview questions

## 1. What is Docker?

**30-second answer.** Docker packages applications into images and runs them as isolated processes.

**2-minute explanation.** Docker Engine runs Linux containers using namespaces, cgroups and a layered filesystem. Docker Desktop runs that engine in a VM on Windows.

```
docker version
```

**Backend use case.** Ship the Task API with the same Node runtime and modules.

**Common mistake.** Assuming a container includes its own kernel.

**Trade-off.** Shared-kernel isolation is efficient and makes host and engine privileges important.

**Follow-up.** How does a container differ from a virtual machine?

## 2. What is the difference between a Docker image and container?

**30-second answer.** An image is the template. A container is a running or stopped instance.

**2-minute explanation.** The image contains immutable filesystem layers and config. Each container receives a writable layer, assigned networks and runtime variables.

```
docker image inspect task-api:local
```

**Backend use case.** Start several instances of the same API artifact.

**Common mistake.** Storing database data in the container writable layer.

**Trade-off.** Immutable images make releases traceable. Writes to container layers disappear with removal.

**Follow-up.** What state survives container replacement?

## 3. What is a Dockerfile?

**30-second answer.** A Dockerfile describes how to assemble an image and how its default process starts.

**2-minute explanation.** The builder evaluates instructions such as FROM, COPY and RUN against the build context. CMD and USER record defaults for the eventual process.

```
docker build -f examples/dockerfiles/Dockerfile.basic -t task-api:basic .
```

**Backend use case.** Compile the API and package it as a deployable artifact.

**Common mistake.** Expecting EXPOSE to open a host port.

**Trade-off.** Narrow copies reduce cache invalidation and avoid sending unrelated files.

**Follow-up.** When do RUN and CMD execute?

## 4. What is a base image?

**30-second answer.** The base is the starting filesystem and runtime configuration.

**2-minute explanation.** The educational image and production build stage use slim Node.js images. The runtime uses a distroless Node.js image pinned by OCI index digest. Docker selects the requested platform manifest.

```
docker buildx imagetools inspect node:26.13.1-trixie-slim
```

**Backend use case.** Keep dependencies and OS tooling consistent across hosts.

**Common mistake.** Using a moving tag and assuming future builds have identical inputs.

**Trade-off.** Slim variants reduce contents. Pins require deliberate updates.

**Follow-up.** How do you patch a pinned base image?

## 5. What are Docker layers?

**30-second answer.** Layers are filesystem changes that can be reused across builds and images.

**2-minute explanation.** A filesystem instruction can add a layer. Later layers overlay it. Removing a file in a later layer hides it while earlier bytes remain stored.

```
docker history task-api:local
```

**Backend use case.** Share the Node base across release builds.

**Common mistake.** Copying a credential then deleting it in a later stage layer.

**Trade-off.** Layer reuse saves time and storage. Secrets must stay out of build inputs and image history.

**Follow-up.** How do multi-stage copies affect layer contents?

## 6. How does Docker build caching work?

**30-second answer.** BuildKit reuses steps when their instruction and relevant inputs still match.

**2-minute explanation.** The manifests change less often than source, so the Dockerfile installs packages before copying source. The cache mount separately keeps downloaded npm tarballs.

```
node scripts/benchmark.mjs
```

**Backend use case.** Rebuild after changing a task route without reinstalling all dependencies.

**Common mistake.** Treating --no-cache as a purge of cache mounts.

**Trade-off.** Reuse improves build speed. Scans and scheduled rebuilds make dependency freshness visible.

**Follow-up.** Which layer reruns after a lockfile edit?

## 7. What is a multi-stage Docker build?

**30-second answer.** Multiple FROM stages build, prune and assemble one runtime image.

**2-minute explanation.** The dependency stage feeds TypeScript compilation and production dependency pruning. The runtime only copies the output it needs.

```
docker build --target build -t task-api:build-stage .
```

**Backend use case.** Ship JavaScript without the compiler or test runner.

**Common mistake.** Copying the entire build directory into the final stage.

**Trade-off.** Smaller artifacts reduce shipping cost and surplus dependencies. Runtime vulnerabilities still need patches.

**Follow-up.** Where should you run a vulnerability scan?

## 8. Why use .dockerignore?

**30-second answer.** It limits what the Docker client sends as build context.

**2-minute explanation.** The repository uses an allowlist so source, manifests and migrations are available while generated output, Git history and local environment files are excluded.

```
docker build --progress=plain -t task-api:local .
```

**Backend use case.** Build safely from a developer checkout that has a populated .env file.

**Common mistake.** Excluding package-lock.json or relying on .gitignore to filter context.

**Trade-off.** Less context can speed transfer and avoid accidental inclusion. Check that new required files are allowed.

**Follow-up.** How does build context differ from WORKDIR?

## 9. Why use npm ci inside Docker builds?

**30-second answer.** It performs a clean install from committed lockfile inputs.

**2-minute explanation.** npm ci fails if the manifest and lockfile disagree, without rewriting either. Use the same Node major and package manager configuration across build and CI where possible.

```
npm ci
```

**Backend use case.** Reproduce tested dependency versions in CI and Docker.

**Common mistake.** Installing with an uncommitted lockfile.

**Trade-off.** Locked versions improve reproducibility. Upgrade dependencies deliberately to address vulnerabilities.

**Follow-up.** What happens when package.json and its lockfile disagree?

## 10. Why should a container run as a non-root user?

**30-second answer.** It reduces the filesystem and process privileges available to the API.

**2-minute explanation.** The runtime uses the distroless nonroot account (UID 65532), and Compose drops capabilities while blocking escalation. Root-owned files are readable by the process.

```
docker run --rm --entrypoint /nodejs/bin/node task-api:local -p "process.getuid()"
```

**Backend use case.** Run an HTTP service that only needs to bind port 3000.

**Common mistake.** Using privileged mode or fixing ownership with blanket chmod.

**Trade-off.** Least privilege limits some consequences of a compromise. Writable mounts still need planned permissions.

**Follow-up.** How would you make a temporary upload directory writable?

## 11. What is Docker Compose?

**30-second answer.** Compose declares and runs a group of related containers.

**2-minute explanation.** The YAML files describe images or builds, networks, volumes, dependencies, environment and health checks. Different projects get different resource identities.

```
docker compose up -d --build --wait
```

**Backend use case.** Bring up the API and database together on one developer machine.

**Common mistake.** Equating service startup with readiness.

**Trade-off.** It reduces local setup overhead. A single host remains a failure domain.

**Follow-up.** What does the --wait flag check?

## 12. What is the difference between Dockerfile and Docker Compose?

**30-second answer.** A Dockerfile builds an image. Compose configures a running stack.

**2-minute explanation.** The Dockerfile creates the reusable API artifact; compose.prod.yaml selects a prebuilt image and supplies secrets, ports and a volume.

```
docker compose -f compose.prod.yaml config --quiet
```

**Backend use case.** Use the same image in two environments with different database credentials.

**Common mistake.** Putting environment-specific passwords in a build argument.

**Trade-off.** Reusable images avoid rebuild churn. Runtime configuration still needs validation.

**Follow-up.** Where do CMD and Compose command interact?

## 13. How do containers communicate?

**30-second answer.** Containers on a shared network connect using service DNS and internal ports.

**2-minute explanation.** Compose registers db on the data bridge. The API connects to db:5432 and only the API's loopback port is published on the host.

```
docker compose exec api /nodejs/bin/node -e 'require("node:dns").lookup("db",console.log)'
```

**Backend use case.** Connect to PostgreSQL without making it reachable on the host.

**Common mistake.** Using a dynamically assigned container IP.

**Trade-off.** Isolated bridges limit reachability. Service DNS works across container recreation.

**Follow-up.** How do you check whether two containers share a network?

## 14. Why does localhost behave differently inside containers?

**30-second answer.** Each container has its own loopback interface.

**2-minute explanation.** A PostgreSQL connection to localhost from the API targets the API network namespace. Use the db service name on the shared network.

```
docker compose exec api /nodejs/bin/node -p "process.env.PGHOST"
```

**Backend use case.** Troubleshoot a migration that exits on database connection failure.

**Common mistake.** Copying host-side PGHOST=127.0.0.1 into Compose.

**Trade-off.** Namespace isolation helps avoid accidental exposure. Diagnose from the same network as the client.

**Follow-up.** When would two processes share loopback?

## 15. What is a Docker volume?

**30-second answer.** A volume is engine-managed persistent storage mounted in a container.

**2-minute explanation.** Compose mounts pgdata at PostgreSQL's data directory. Removing or replacing a container leaves the named volume available under the same project.

```
docker volume ls --filter name=pgdata
```

**Backend use case.** Preserve task data after a new API image deploys.

**Common mistake.** Running down -v during a routine restart.

**Trade-off.** Volumes give durable local storage. Host disk loss still needs off-host backup.

**Follow-up.** How can you tell which volume the container is using?

## 16. How do you persist PostgreSQL data?

**30-second answer.** Mount its data directory on a named volume and test backup and restore.

**2-minute explanation.** PostgreSQL 17 in this repository writes to /var/lib/postgresql/data. Recreate the database container and query the same row after readiness returns.

```
docker compose up -d --force-recreate --wait
```

**Backend use case.** Retain a task across a release rollback.

**Common mistake.** Starting a new Compose project and assuming it shares the previous volume.

**Trade-off.** Persistence costs disk capacity and requires backup retention and tested restores.

**Follow-up.** How would you plan a major PostgreSQL upgrade?

## 17. What is the difference between a bind mount and a named volume?

**30-second answer.** A bind mount maps a chosen host path. A named volume is managed by Docker.

**2-minute explanation.** The stack bind-mounts the read-only Prometheus config and uses a volume for database files. The volume identity follows the Compose project.

```
docker inspect --format '{{json .Mounts}}' CONTAINER
```

**Backend use case.** Ship a Git-tracked scrape config and durable DB state.

**Common mistake.** Using a broad writable host bind mount.

**Trade-off.** Bind mounts are transparent but host-specific. Named volumes need deliberate export or backup.

**Follow-up.** When should a config mount be read-only?

## 18. What is the difference between EXPOSE and published ports?

**30-second answer.** EXPOSE records metadata. Publishing forwards traffic from a host socket.

**2-minute explanation.** The API image declares 3000. Compose publishes loopback host traffic to that port; db:5432 remains reachable on its bridge.

```
docker compose port api 3000
```

**Backend use case.** Expose the API to a local reverse proxy without exposing the database.

**Common mistake.** Publishing all interfaces while assuming EXPOSE limits access.

**Trade-off.** Loopback reduces network exposure. Public access needs explicit proxy and firewall decisions.

**Follow-up.** How do you use an ephemeral host port?

## 19. How do you manage environment variables in Docker?

**30-second answer.** Supply per-environment values at runtime and validate them during startup.

**2-minute explanation.** Compose uses an env file for interpolation and explicitly passes values to containers. Node validates ports, log level and credentials before listening.

```
docker compose --env-file .env config --quiet
```

**Backend use case.** Promote a single digest with different environment files.

**Common mistake.** Assuming every interpolation variable is forwarded to the container.

**Trade-off.** Runtime config preserves artifact reuse. Avoid displaying interpolated secrets.

**Follow-up.** How do Docker build ARG and runtime ENV differ?

## 20. How do you handle secrets?

**30-second answer.** Keep them out of source and image layers, and scope them to the runtime identity.

**2-minute explanation.** Local development reads ignored environment files. Registry authentication uses GITHUB_TOKEN in GitHub Actions. Use operational secret stores and a narrower runtime database role on shared infrastructure.

```
docker login ghcr.io -u YOUR_USERNAME --password-stdin
```

**Backend use case.** Pull a private package with a read-only identity.

**Common mistake.** Printing docker compose config with populated secrets to a shared log.

**Trade-off.** Runtime environment variables are easy to wire but inspectable by engine operators.

**Follow-up.** How would you rotate the database password?

## 21. What is a container health check?

**30-second answer.** It is a periodic in-container command that reports health through its exit status.

**2-minute explanation.** Docker executes the Node readiness script, applies a timeout and records health after repeated failures. Inspect the health history when the probe fails.

```
docker inspect --format '{{json .State.Health}}' CONTAINER
```

**Backend use case.** Wait for the API schema query to succeed before declaring a deployment ready.

**Common mistake.** Assuming Docker restart policies trigger on unhealthy alone.

**Trade-off.** Frequent probes detect outages sooner and spend more database capacity.

**Follow-up.** Which probe should gate deployments?

## 22. What is the difference between liveness and readiness?

**30-second answer.** Liveness checks process responsiveness. Readiness checks whether it should serve traffic.

**2-minute explanation.** The API stays live during a database outage and returns 503 for readiness. Restarting on every database outage can amplify an incident.

```
curl -i http://127.0.0.1:3000/health/ready
```

**Backend use case.** Drain traffic while the database is down and resume after recovery.

**Common mistake.** Making liveness depend on every downstream service.

**Trade-off.** Readiness calls must be bounded and cheap under load.

**Follow-up.** What happens when the pool is exhausted?

## 23. How do you handle graceful shutdown in Node.js?

**30-second answer.** Stop accepting new requests, drain current requests, then close dependencies.

**2-minute explanation.** The API listens for SIGTERM and SIGINT, marks itself draining, awaits HTTP close and pool.end, then forces a nonzero exit if the deadline expires.

```
docker compose stop api
```

**Backend use case.** Replace a container without interrupting normal short requests.

**Common mistake.** Exiting immediately in the signal handler or allowing shutdown to hang.

**Trade-off.** Long drains help clients finish and increase rollout time. Align container and app deadlines.

**Follow-up.** How would you handle WebSocket connections?

## 24. What is CI/CD?

**30-second answer.** CI checks every change. Delivery packages and promotes tested artifacts.

**2-minute explanation.** Actions runs static checks, unit and database tests, image builds and container verification. A version-tag workflow reruns checks and pushes a scanned image.

```
git tag -a v1.0.0 -m 'Release 1.0.0'
```

**Backend use case.** Produce a traceable deployable artifact from verified source.

**Common mistake.** Building and publishing untrusted pull-request code with credentials.

**Trade-off.** More end-to-end gates cost runner time and catch packaging failures early.

**Follow-up.** How do continuous delivery and deployment differ?

## 25. How do GitHub Actions workflows work?

**30-second answer.** Events start jobs on runners, and jobs execute steps with scoped credentials.

**2-minute explanation.** CI runs on PRs and main pushes and is reusable by the tag workflow. The publish job waits for verification and alone has package write permissions.

```
needs: verify
```

**Backend use case.** Block image publication if PostgreSQL tests or Docker checks fail.

**Common mistake.** Using broad permissions at workflow scope.

**Trade-off.** Pinned actions reduce supply-chain drift but require maintenance.

**Follow-up.** How do you prevent malicious PRs from accessing release credentials?

## 26. How do you run database integration tests in CI?

**30-second answer.** Start an isolated database service, wait for health and run migrations and tests.

**2-minute explanation.** Actions provisions PostgreSQL with a fixture password and a random host port. Migrations create constraints. Tests create unique rows and clean up IDs they own.

```
npm run test:integration
```

**Backend use case.** Validate SQL updates including explicit null descriptions.

**Common mistake.** Sharing production credentials or truncating an unknown database.

**Trade-off.** Real database tests take longer and catch SQL and connection errors mocks miss.

**Follow-up.** How would you isolate parallel schema-changing tests?

## 27. How do you publish Docker images to GHCR?

**30-second answer.** Authenticate with scoped credentials, push versioned tags and record the digest.

**2-minute explanation.** The tag workflow checks version and commit ancestry, builds an OCI-labeled image, scans it and pushes version and SHA references using GITHUB_TOKEN.

```
docker pull ghcr.io/arunrajj-dev/dockerized-api-deployment@sha256:DIGEST
```

**Backend use case.** Promote the verified artifact to a Compose host.

**Common mistake.** Assuming the package is public or pushing only latest.

**Trade-off.** Private visibility limits exposure. Consumers need registry access.

**Follow-up.** How do you handle a partially completed release?

## 28. Why should deployment images use version tags or digests?

**30-second answer.** Explicit identifiers make releases traceable, and digests pin exact registry content.

**2-minute explanation.** A tag conveys release intent and is mutable at registry level unless operational controls prevent overwrites. A digest remains tied to the manifest bytes.

```
docker buildx imagetools inspect IMAGE:VERSION
```

**Backend use case.** Deploy the same artifact to test and a VPS.

**Common mistake.** Assuming a version tag is physically immutable.

**Trade-off.** Digest pinning makes promotion predictable. You must deliberately update pins for patches.

**Follow-up.** How does an OCI index digest differ from a platform manifest digest?

## 29. How do you roll back a failed container deployment?

**30-second answer.** Redeploy the previous healthy image reference and verify readiness and known data.

**2-minute explanation.** Use the same Compose project to retain volumes. The test deploys A, B and an unhealthy image, then returns to A and checks the original task.

```
node scripts/local.mjs rollback taskapi-local .env task-api:rehearsal-a
```

**Backend use case.** Recover after a bad API release without replacing PostgreSQL data.

**Common mistake.** Changing the project name or assuming an image rollback reverses schema changes.

**Trade-off.** Fast image rollback depends on backward-compatible data. Destructive changes need recovery planning.

**Follow-up.** What would force you to roll forward?

## 30. How do you monitor a containerized Node.js API?

**30-second answer.** Use structured logs for individual requests and metrics for trends.

**2-minute explanation.** JSON logs include correlation IDs and route templates. Prometheus scrapes counters, latency histograms, uptime, memory and event loop stats.

```
docker compose --profile monitoring up -d --wait
```

**Backend use case.** Diagnose latency growth and database availability errors.

**Common mistake.** Using raw task IDs or request IDs as metric labels.

**Trade-off.** Bounded labels limit time-series growth. Metrics and logs require controlled access.

**Follow-up.** What would you alert on first?

## 31. How do you troubleshoot an unhealthy Docker container?

**30-second answer.** Inspect health history, process logs and dependencies from the same network.

**2-minute explanation.** Check which probe failed, query live and ready, confirm DB health and verify shared network and credentials. Compare image version and startup logs.

```
docker compose logs --tail 100 api db
```

**Backend use case.** Distinguish a dead Node process from a PostgreSQL outage.

**Common mistake.** Restarting repeatedly without retaining diagnostic evidence.

**Trade-off.** Readiness avoids serving traffic during dependency failures. Probes must have short timeouts.

**Follow-up.** Why would Compose say unhealthy while docker ps shows running?

## 32. How do you reduce Docker image size?

**30-second answer.** Choose a suitable base and copy only runtime artifacts and dependencies.

**2-minute explanation.** Separate build, dependency pruning and runtime stages. The production filesystem has compiled JS, SQL and production modules; the educational image retains the source and TypeScript.

```
docker image ls task-api
```

**Backend use case.** Reduce the time a new host spends pulling an API release.

**Common mistake.** Deleting large files in later layers and expecting prior layers to shrink.

**Trade-off.** Smaller images transfer faster. Minimal variants can complicate diagnostics or native dependencies.

**Follow-up.** Which files should you keep large enough for debuggability?

## 33. How do you scan container images for vulnerabilities?

**30-second answer.** Scan the actual runtime image and apply remediation based on findings and reachability.

**2-minute explanation.** The release job uses Trivy to scan the same image later pushed. Dependency scans complement OS package analysis. Derived image data stays local during the offline scan.

```
bash scripts/scan-image.sh task-api:local
```

**Backend use case.** Block high or critical findings before publication.

**Common mistake.** Treating a clean result as a security guarantee.

**Trade-off.** Strict gates delay releases when fixes are unavailable. Track build inputs and remediation decisions.

**Follow-up.** How would you handle a critical finding without a patch?

## 34. What are the limitations of Docker Compose in production?

**30-second answer.** Compose fits one host and provides limited rollout and high-availability controls.

**2-minute explanation.** It can configure dependencies, networks and volumes, but host failure can take out every service and there is no cross-host scheduler. A single API replacement can briefly interrupt traffic.

```
docker compose -f compose.prod.yaml ps
```

**Backend use case.** Run a small internal API with simple operations.

**Common mistake.** Assuming replicas on one host solve host availability.

**Trade-off.** Operational simplicity is valuable until recovery or traffic requirements outgrow one machine.

**Follow-up.** What signals justify moving away from Compose?

## 35. How would you deploy and scale a containerized Node.js API?

**30-second answer.** Deploy a known digest behind an authenticated proxy, then scale based on measured bottlenecks.

**2-minute explanation.** Keep API instances stateless. Use replicas behind a reverse proxy, budget total pool connections, and plan database backup, upgrades and observability.

```
docker compose -f compose.prod.yaml up -d --wait
```

**Backend use case.** Scale read traffic while preserving tasks and release traceability.

**Common mistake.** Adding replicas with a fixed host port or exhausting PostgreSQL's connection limit.

**Trade-off.** More replicas can increase throughput and infrastructure cost. Database capacity and tail latency remain constraints.

**Follow-up.** What changes if you need multi-region writes?
