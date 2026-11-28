# Run the API

## Deploy and roll back

Build two distinct artifacts for a local rehearsal. For remote artifacts, use the GHCR digest from the publish summary. Compose project identity controls which volume is attached.

```sh
docker build --build-arg APP_VERSION=1.0.0 --build-arg APP_REVISION=local-a -t task-api:rehearsal-a .
docker build --build-arg APP_VERSION=1.1.0 --build-arg APP_REVISION=local-b -t task-api:rehearsal-b .
node tests/container/verify.mjs task-api:rehearsal-b task-api:rehearsal-a
node scripts/local.mjs deploy taskapi-local .env task-api:rehearsal-b
node scripts/local.mjs rollback taskapi-local .env task-api:rehearsal-a
curl -fsS http://127.0.0.1:3000/health/ready
```

The verifier provisions an isolated project and a randomly allocated API port. It creates a row on A, deploys B, checks build info, triggers a database outage, recreates both containers, deploys an image with a failing readiness probe, then restores A and reads the original row. The script also checks container settings and graceful termination. The deployment script waits for readiness and returns a failing exit code if the service is unhealthy. Operators explicitly select the rollback image. Keep version tags immutable in the registry and use a digest for production promotions. A changed Compose project name creates a fresh volume.

Application rollback leaves the database schema in place. Use additive migrations first, deploy readers that accept both schema versions, backfill gradually and remove old columns after the rollback window. Test application version A against the schema after B. If a migration destroys data, recovery requires a tested backup or a repair migration.

## Publish and pull from GHCR

CI runs without package write permissions. A version tag such as `v1.0.0` triggers release CI on the tagged commit. The release job requires that commit to be reachable from `main` and match the package version, then builds with BuildKit cache, scans the image and uses repository `GITHUB_TOKEN` credentials to push the same image under the version and full SHA tags. It confirms that both tags resolve to the same digest.

Push a release tag only when deliberately releasing. Restrict tag creation and updates with a repository ruleset. The workflow checks for preexisting tags before pushing. If only one tag is pushed, review both registry references and build provenance before repairing the incomplete release. Configure package Actions access if a previously created package is detached from this repository. GitHub may initially create the package as private. Manage package visibility separately from repository visibility. [GitHub publishing guide](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images).

For a private package, authenticate the deployment host with a GitHub identity that has package read access. Supply the read token through stdin to `docker login ghcr.io -u YOUR_USERNAME --password-stdin`. Pull the selected digest or let the deployment script pull it when absent. On a Linux VPS install Docker and Compose, keep the API on loopback and terminate TLS and authenticate task routes at a reverse proxy. Keep PostgreSQL unexposed and schedule encrypted backups off-host.

## Health, monitoring and shutdown

`/health/live` checks process responsiveness. Readiness also checks the database and schema, with a one-second pool acquisition timeout and a two-second query timeout. Compose starts the API after the database reports healthy. A runtime database failure makes the API unhealthy while liveness remains green. Docker's health status alone does not restart a running unhealthy container. Alert on sustained readiness errors.

```sh
docker compose --profile monitoring up -d --wait
curl -fsS http://127.0.0.1:9090/api/v1/targets
curl -fsS http://127.0.0.1:3000/metrics
```

Use a blank `OPS_TOKEN` for this local-only scrape profile. For production scraping, set an operations token and configure the scraper's bearer credentials from a mounted secret file. Track `rate(api_requests_total[5m])`, latency histograms, database failures and process memory. Route templates and status classes bound cardinality. Metrics reset on process replacement. Request and deployment events go to Docker logs. Configure log rotation and external retention for long-lived hosts.

On SIGTERM or SIGINT the server stops accepting new connections, waits for in-flight requests, closes the PostgreSQL pool and logs the outcome. After the configurable deadline it exits 1 so stuck requests cannot delay termination indefinitely. Compose gives the API 15 seconds by default. Adjust the stop grace period if you raise the application deadline above it.

## Security and reproducibility

Run the API as UID `65532`, use a read-only root filesystem, drop capabilities, block privilege escalation and set resource limits. PostgreSQL retains the writes and initialization privileges it needs. The demo database owner is used for startup DDL. Use a separate migration identity and restricted application role in a shared environment. Environment files are convenient locally and visible to operators with container inspection rights. Treat Docker engine access as privileged and use a deployment secret store for real credentials. Build arguments and image labels can appear in metadata. Use BuildKit secret mounts if builds need temporary registry credentials.

```sh
npm audit --omit=dev
bash scripts/scan-image.sh task-api:local
```

Update pinned digests deliberately, rebuild and run tests before promotion. Scanners depend on package detection, advisory data and update frequency. Review findings and compensate for scanner gaps with access controls and runtime monitoring. Lockfiles and pinned digests make inputs repeatable. BuildKit versions, target architecture, build timestamps, platform-specific optional packages and provenance can still affect image bytes. Compare build inputs and image config, record the published digest and use it across environments.

Back up with `node scripts/local.mjs backup <project> <env-file> <dump-file>`. Restore into an empty development project with the database service started and the API stopped. Review the dump before sharing it because it can contain task data. See the [volume lab](docker-labs.md#persistent-volumes) for a full exercise.
