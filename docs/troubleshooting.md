# Troubleshoot a container deployment

Build the local image with `docker build -t task-api:local .`. Run each drill independently in a POSIX shell. Start `docker compose -p taskapi-dev-drill up -d --wait` with a populated local environment for the health and volume drills. Stop that stack before the port exercise. The expected output below is diagnostic guidance and can vary by engine and platform.

## 1. Container exits immediately

```sh
docker run --name taskapi-drill-exit task-api:local
docker logs taskapi-drill-exit; docker inspect --format '{{.State.ExitCode}}' taskapi-drill-exit
```

Expect startup_failed and a nonzero exit. Required PGPASSWORD is missing. Set the required runtime environment and recreate. Validate required variables before starting Compose.

## 2. Port already in use

```sh
docker run -d --name taskapi-drill-port -p 127.0.0.1:3000:3000 --entrypoint /nodejs/bin/node task-api:local -e 'require("node:http").createServer((req,res)=>res.end("holder")).listen(3000,"0.0.0.0")'
docker compose -p taskapi-dev-drill up -d
docker ps --filter publish=3000
```

Expect port is already allocated. Two containers claim the same host port. Remove the drill holder or choose another API_PORT. Check published bindings before rollout.

## 3. Database connection refused

```sh
docker run --name taskapi-drill-refused -e PGPASSWORD=fixture -e PGHOST=127.0.0.1 task-api:local
docker logs taskapi-drill-refused
```

Expect DATABASE_STARTUP_FAILED. No listener exists on container loopback port 5432. Use the Compose network and db service hostname. Keep database environment aligned with deployment networking.

## 4. Incorrect hostname

```sh
docker run --name taskapi-drill-dns -e PGPASSWORD=fixture -e PGHOST=no-such-db.invalid task-api:local
docker logs taskapi-drill-dns; docker run --rm --entrypoint /nodejs/bin/node task-api:local -e 'require("node:dns").lookup("no-such-db.invalid",console.log)'
```

Expect DATABASE_STARTUP_FAILED. The DNS lookup returns ENOTFOUND. Host name cannot resolve from that container. Use db and attach the container to the data bridge. Verify service discovery with the DNS lab.

## 5. Missing or malformed environment

```sh
docker run --name taskapi-drill-env -e PGPASSWORD=fixture -e PORT=wrong task-api:local
docker logs taskapi-drill-env
```

Expect Invalid environment variables: PORT. Environment schema rejected the port. Set PORT to an integer between 1 and 65535. Validate runtime configuration before deployment.

## 6. Running container becomes unhealthy

```sh
docker compose -p taskapi-dev-drill stop db
docker compose -p taskapi-dev-drill ps; curl -i http://127.0.0.1:3000/health/ready; curl -i http://127.0.0.1:3000/health/live
```

Expect ready HTTP 503 and API eventually unhealthy. Liveness stays 200. Readiness query cannot reach PostgreSQL. Start db with docker compose up -d --wait db and poll readiness. Alert on sustained database and readiness errors.

## 7. Application crash

```sh
docker run --name taskapi-drill-crash --entrypoint /nodejs/bin/node task-api:local -e 'throw Error("synthetic crash")'
docker logs taskapi-drill-crash
```

Expect stack trace and exit 1. Unhandled exception terminated a Node.js process. Fix the exception and replace the container. Test startup and inspect restarts and exit codes.

## 8. Permission errors

```sh
docker run --name taskapi-drill-perms --entrypoint /nodejs/bin/node task-api:local -e 'require("node:fs").writeFileSync("/app/dist/server.js", "test")'
docker logs taskapi-drill-perms; docker image inspect --format '{{.Config.User}}' task-api:local
```

Expect EACCES. The runtime UID cannot overwrite the root-owned compiled server file. Write permitted ephemeral files to a dedicated mount. Keep the image read-only and configure writable paths deliberately.

## 9. Volume appears empty

```sh
docker compose -p taskapi-dev-drill-other up -d --wait db
docker volume inspect taskapi-dev-drill_pgdata taskapi-dev-drill-other_pgdata
```

Expect a second project-scoped pgdata volume exists. The new project name selected a new volume. Return to the original project name or restore into a planned volume. Record the project and volume identity before deployment.

## 10. Container memory limit

```sh
docker run --name taskapi-drill-memory --memory 64m --memory-swap 64m --entrypoint /nodejs/bin/node task-api:local -e 'const keep=[]; for(;;)keep.push(Buffer.alloc(8*1024*1024,42))'
docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' taskapi-drill-memory
```

Expect exit 137 and OOMKilled true. Resident memory exceeded the configured cgroup limit. Fix runaway allocations or resize after measuring. Bound inputs and alert on rising RSS.

## 11. Build cache seems stale

```sh
node scripts/benchmark.mjs
docker build --progress=plain -t task-api:local .
```

Expect CACHED on unchanged stages and reruns after input changes. The changed path is outside a COPY input or the wrong context was supplied. Build from repo root and check .dockerignore and layer inputs. Keep manifest, source and artifact copies explicit.

## 12. Image pull failure

```sh
docker pull ghcr.io/arunrajj-dev/dockerized-api-deployment:this-tag-does-not-exist
docker image ls task-api
```

Expect denied or manifest unknown, depending on credentials. The tag is absent or package credentials are missing. Authenticate with package read access and pull a recorded digest. Check registry access and verify digest before rollout.

Remove stopped drill containers with `docker rm taskapi-drill-exit taskapi-drill-refused taskapi-drill-dns taskapi-drill-env taskapi-drill-crash taskapi-drill-perms taskapi-drill-memory`. Stop and remove the port holder with `docker stop taskapi-drill-port` and `docker rm taskapi-drill-port`. Shut down the named Compose projects with `docker compose -p taskapi-dev-drill down` and `docker compose -p taskapi-dev-drill-other down`. These Compose commands preserve volumes.
