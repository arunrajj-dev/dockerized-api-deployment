# Docker labs

Run these commands from the repository root. For stateful exercises copy `.env.example` to `.env`, set a local database password and use a unique `taskapi-dev-*` project.

## Image and container lifecycle

```sh
docker build -f examples/dockerfiles/Dockerfile.basic -t task-api:basic .
docker image ls task-api
docker run -d --name task-api-lab --entrypoint node task-api:basic -e 'setInterval(() => {}, 1000)'
docker ps --filter name=task-api-lab
docker exec task-api-lab id
docker exec task-api-lab sh -c 'echo transient > /tmp/demonstration'
docker inspect --format '{{.Config.User}} {{.State.Status}} {{.HostConfig.NetworkMode}}' task-api-lab
docker logs task-api-lab
docker stop task-api-lab
docker rm task-api-lab
```

- `build` executes the Dockerfile against the repository-root build context and produces an image. `image ls` lists locally tagged images.
- `run` creates and starts a container with a writable filesystem layer above the image. `ps` lists running containers and `ps -a` includes stopped ones.
- `exec` runs a command inside an existing running container. `inspect` exposes configuration and runtime state. `logs` reads captured stdout and stderr.
- `stop` sends the configured stop signal and waits before forcing termination. `rm` removes the stopped container and its writable layer. Another container from the same image has no `/tmp/demonstration`.

The educational Dockerfile uses `FROM` to select the Node base, `WORKDIR` to set the active directory, `USER` to set process identity, `COPY` to transfer inputs, `RUN` to install and compile, `ENV` for runtime defaults, `EXPOSE` as port metadata, and `CMD` to start Node directly. It retains TypeScript and development packages and has no image health probe. Use the root Dockerfile when deploying.

## Image layers and cache

The dependency stage copies the manifests first. `npm ci` uses the lockfile and fails if it disagrees with the manifest. The npm cache mount can reuse downloaded packages even when the install layer reruns. Compilation copies source later. The separate production dependency stage reuses the locked dependency layer and prunes development modules without reaching the registry. The final distroless image contains compiled output and a small set of runtime files. It has no shell or npm. Inspect it with Node or Docker from the host. The allowlist in `.dockerignore` keeps the context small and excludes local secrets, Git files, tests and generated output.

```sh
node scripts/benchmark.mjs
docker history task-api:local
```

The benchmark builds a temporary copy with uncached layers, builds unchanged, edits source, then adds a dependency and regenerates the lockfile. Match the elapsed times to `CACHED` lines in the plain output. `--no-cache` bypasses layer reuse but leaves the base image and persistent package download cache available. See [observed timings](verification.md).

## Networks and ports

```sh
docker compose -p taskapi-dev-network up -d --build --wait
docker compose -p taskapi-dev-network exec api /nodejs/bin/node -e 'require("node:dns").lookup("db", (error, address) => { if (error) throw error; console.log(address) })'
docker network inspect taskapi-dev-network_data
docker compose -p taskapi-dev-network port api 3000
docker compose -p taskapi-dev-network exec db pg_isready -U tasks -d tasks
docker compose -p taskapi-dev-network down
```

Compose creates project-scoped bridge networks. Docker DNS resolves `db` on the shared data network. Container loopback addresses refer to each container's own network namespace. Port 5432 is reachable by the API over the bridge. The database has no published port in the default or production stack. The development override provides a loopback binding and makes the data bridge non-internal so the host connection works. `EXPOSE` provides metadata, while `ports` sets up actual forwarding.

## Persistent volumes

```sh
docker compose -p taskapi-dev-storage up -d --wait
curl -fsS http://127.0.0.1:3000/api/tasks -H 'Content-Type: application/json' -d '{"title":"Volume demonstration"}'
docker volume inspect taskapi-dev-storage_pgdata
docker compose -p taskapi-dev-storage up -d --force-recreate --wait
curl -fsS http://127.0.0.1:3000/api/tasks
node scripts/local.mjs backup taskapi-dev-storage .env local.dump
docker compose -p taskapi-dev-storage down
docker compose -p taskapi-dev-restore up -d --wait db
node scripts/local.mjs restore taskapi-dev-restore .env local.dump
docker compose -p taskapi-dev-restore up -d --wait api
curl -fsS http://127.0.0.1:3000/api/tasks
```

A named volume survives replacing containers and running `compose down`. `compose down -v` deletes the data volume. Use `node scripts/local.mjs reset taskapi-dev-restore .env --delete-dev-data` only for a disposable project. The reset requires the dedicated prefix and an explicit deletion flag. Inspect the named volume and back it up before any reset.
