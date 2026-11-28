# Dockerized API interview questions

## 1. What is Docker?

**30-second answer.** Docker packages applications into images and runs them as isolated processes.

**2-minute explanation.** Docker Engine runs Linux containers using namespaces, cgroups and a layered filesystem. Docker Desktop runs that engine in a VM on Windows.

On Linux, the engine allocates a network namespace, attaches the filesystem and starts the configured process. You can inspect those settings with the client while the process runs. Stopping it makes the container stop even if the filesystem still exists. Docker Desktop adds a Linux VM boundary on Windows, so the reported engine platform can differ from the host shell platform.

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

The image can be selected by tag or digest, then a container receives its own process, network addresses and writable storage. For an API redeploy, Docker can use the same image layers while creating a new container with new environment settings. The database uses a separate volume to keep state independent of both artifacts. Compare image configuration with container configuration to see which runtime settings were applied.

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

Build the educational file with the repository root as the context because the manifests and source live there. The path supplied with the file option picks the instructions and leaves the build context unchanged. Package installation and TypeScript compilation run during image construction. The exec-form command becomes the container's default command and handles signals directly.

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

The tag makes the selected release readable and the digest identifies the manifest bytes. A multi-architecture index records a manifest for each platform, so different architectures can use different payloads under one index. The build and runtime stages use the same Debian generation for compatibility. Upgrade the base deliberately and rerun tests and scanning against the newly built app artifact.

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

The client can transfer only missing layers when pulling an artifact whose base is already cached. Container writes go to a writable overlay rather than changing shared image bytes. An API response can change when the new image is run with a different database, even though its application layers are identical. The engine can remove a stopped container independently of the local image reference.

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

With the benchmark, inspect plain BuildKit output alongside wall-clock time to tell a layer hit from a merely fast install. A source-only change reruns TypeScript compilation while retaining npm installation and production pruning. A dependency change invalidates the manifest copy and both downstream branches. Keep the download cache in scope when comparing builds because an uncached layer can still use previously downloaded npm packages.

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

One build layer runs npm ci against both committed manifests. The compile stage and production pruning stage can branch from it independently. The runtime copies the pruned module tree, compiled JavaScript, migration and probe. The final stage uses a base without a shell or package manager, so diagnostic commands use the Node binary directly. Build-time tools remain available to the earlier stages.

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

The context contains paths relative to the final argument of docker build. It gives COPY a finite, explicit set of inputs and lets the client filter files before they reach the builder. In this repository the migration and health probe are runtime inputs, so they have exceptions to the deny-by-default policy. A copied source directory still needs to avoid secrets, and common credential file patterns are explicitly excluded.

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

Clean installation avoids state from an existing node_modules directory. Platform-specific optional dependencies can differ between Windows and Linux even with the same lockfile, which is why the container install runs inside a Linux build stage. Cache the downloaded archives rather than copying host dependencies. Run the compiled app and container checks after lockfile updates so shape and platform changes are tested.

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

Distroless config sets UID and GID to 65532, so the default process has regular user privileges. Compose further removes Linux capabilities and marks the root filesystem read-only. Distinguish the image identity from Compose policy because `docker run` without Compose can still have a writable layer. A user who owns a writable volume may write to it even without root privileges.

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

Compose config brings up the data bridge, edge bridge and named volume in the same project. `depends_on` waits for the PostgreSQL health check. The API applies a migration and the Docker readiness probe then confirms the schema is usable. Use the development override for a loopback database port or the production file to select a previously built artifact.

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

`docker build` can run without a configured database because the Dockerfile only packages application files and dependencies. Compose injects runtime variables when the API container is created and binds the configured port into the host. It also decides whether to build an image locally or use the requested prebuilt reference. Build metadata such as application version is independent of the password supplied when deploying.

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

DNS records follow service endpoints as containers are recreated. The API belongs to both networks so it can reach PostgreSQL and receive local traffic, while Prometheus uses the edge network for scrapes. PostgreSQL's health check runs inside the database container. For connectivity debugging, test DNS and application readiness from the same namespace and verify that both services belong to the expected project.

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

Address selection depends on where the client runs. The host development process connects to the published loopback port, while the Compose API uses service DNS and the default internal port. The PostgreSQL container uses its own loopback listener for its health check. Checking the port with Docker from the host establishes the mapping before investigating application credentials.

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

A named volume can be shared by replacement containers and inspected independently of the container that mounts it. In this project Compose prefixes its resource name with the project identity. The data lives at PostgreSQL's version-specific data directory. A database backup should use a logical export or a storage snapshot with appropriate consistency guarantees, depending on the recovery plan.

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

Start with a logical dump and restore it into a fresh project, confirm a known task and then measure the elapsed recovery time. Reusing a named volume generally assumes the PostgreSQL data format is compatible. For a major upgrade, plan a supported migration such as export and restore or pg_upgrade. The API image rollback leaves the database server and its data format in place.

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

The named volume can be reused under the same Compose project and Docker chooses where to store it. The Prometheus bind mount resolves against checked-in configuration on the host, so the file path and permissions matter when moving the stack. Read-only bind mounts make sense for process configuration. An operator can still change the source file from the host and roll out that change deliberately.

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

The container can listen on port 3000 without publishing it. The host binding specifies both the local address and the host port, and traffic routes to the container port. A service inside the Compose bridge uses the container port directly. In the verification script an ephemeral host port avoids conflicts between disposable projects and is resolved with docker compose port.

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

An environment file used by Compose provides inputs for substitutions. The services' environment blocks decide which values get passed to the process. Node treats a malformed port or absent secret as a startup error and the structured log identifies variable names only. The host command can load its own .env file while the CI job passes variables directly from a disposable database service.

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

Application needs and release needs differ. The app requires a database credential, while the publish job needs package write permission only after checks. Keep those contexts separate and validate configuration without printing values. Docker image metadata and history may expose build arguments, so build-time credentials belong in a temporary BuildKit secret mount when a real build requires one.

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

The probe runs on a schedule and exits nonzero if it receives an unsuccessful response or times out. The Docker engine records successive results and applies the configured retry threshold. A readiness failure can occur even while the API still responds to liveness. Compose waits on health when bringing the stack up, which prevents an immediately unavailable app from being treated as a successful deployment.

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

Readiness can also fail if pool acquisition is saturated or if the expected task table is absent. Acquisition and query timeouts bound how long a dependency check can wait. When draining begins the service stops accepting new connections. In a multi-instance deployment, a proxy can use readiness to avoid unhealthy backends while letting the process recover its dependencies.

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

Node handles signals through registered listeners, and Docker's exec-form command ensures the process receives the stop signal. Closing the HTTP server prevents new connections and lets existing responses finish before the pool closes. Requests that exceed the application deadline can be interrupted. The container grace period should leave enough time for the application's timer to expire and emit its structured failure log.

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

The workflow exercises TypeScript, validation, PostgreSQL and container behavior before promoting an image. Container tests catch problems with runtime users, missing files, networking and probe failures that a Node unit suite would miss. Continuous delivery creates a versioned artifact ready to deploy, while the deployment script remains an explicit operation that selects a digest and waits for readiness.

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

A reusable workflow lets release CI run the same checks on the exact tagged source. Pull-request and default-branch jobs have read access and use fixture database credentials. A separate publish job checks the tag and its ancestry, scans artifacts in an isolated container and then authenticates to the registry. Pinning action references makes their implementation changes visible in code review.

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

The project CI runner publishes the service database on a randomly assigned local port and passes that port to the test process through job context. The test migrates an isolated database, confirms repeatability, exercises null and omitted update fields and reads from another pool. Real engine behavior catches parameter type and transaction errors. A production-like test would also exercise the same migration privileges as deployment.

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

Registry pushes upload content-addressed layers and associate a tag with the resulting manifest. The release checks that both tags within the package resolve to the same digest. A digest-based pull can then retrieve exactly that artifact. For private packages, verify package access separately from repository access and use a package-read credential on the deployment host.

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

Tags are easier to read in release notes, and full commit tags help trace what code was built. The digest is the deployment identity because any registry tag can be moved unless publication controls disallow it. In a multi-platform image the top-level digest represents an index and a platform node has its own digest. Record which identity your deployment expects.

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

If B has already changed the schema, A must still read and write with that schema for image rollback to be safe. Use additive migrations and keep rollback candidates available in the registry. Verify readiness and a stable task after the swap, because a green process can still serve the wrong project or a fresh database. Document irreversible changes with a tested recovery plan.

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

Request counters and latency distributions make it possible to compare throughput and tail latency without storing request bodies. Database check failures explain a class of readiness outages. Logs help correlate a specific request through the response header. In memory metrics reset when containers are replaced, so scrape them externally if historical comparisons matter.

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

Start by checking whether the process stopped, restarted or remained running with a failed health check. If live is 200 and ready is 503, inspect the database and its network path before replacing the API. Confirm which image and env variables were selected without printing secrets. Compare the Compose services and probe history against the expected deployment configuration.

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

The education stage compiles and runs but retains build dependencies. A production stage can prune development dependencies, copy only the artifacts needed by Node and use a smaller base. Measure using comparable image metadata and the same platform. Poorly chosen copy order increases layer churn, so size and build-cache performance should be checked independently.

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

Run the scanner against a saved image after downloading the advisory database, so the image contents stay offline during analysis. `npm audit` provides a separate view of npm advisories. Findings in OS packages may differ in severity across vendors. Triage them with the distro and upstream reports, and record which image was scanned to support a reproducible release decision.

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

Compose keeps service and volume identities predictable and offers a simple stop, replace and wait sequence. It cannot add another host when resource limits are reached or ensure a second healthy instance receives traffic during a rollout. **Host redundancy** and **database recovery** are separate decisions. Restore tests, monitoring and a reverse proxy can extend the single-host setup without introducing a scheduler prematurely.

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

Use persistent PostgreSQL storage and keep API sessions and data out of container memory where possible. Per-replica pool size multiplied by replica count must fit below PostgreSQL's connection budget. A proxy can spread requests and gate rollout on readiness. Scale with evidence such as CPU, connection saturation, queueing and database latency, then choose changes that remove the measured bottleneck.

```
docker compose -f compose.prod.yaml up -d --wait
```

**Backend use case.** Scale read traffic while preserving tasks and release traceability.

**Common mistake.** Adding replicas with a fixed host port or exhausting PostgreSQL's connection limit.

**Trade-off.** More replicas can increase throughput and infrastructure cost. Database capacity and tail latency remain constraints.

**Follow-up.** What changes if you need multi-region writes?
