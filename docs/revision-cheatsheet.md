# Revision cheat sheet

| Topic              | Recall and try                                                                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Image vs container | Image supplies immutable layers. Container adds runtime config, a writable layer and a process. Compare `docker image inspect` and `docker inspect`. |
| Build speed        | Copy manifest and lockfile before source. Distinguish layer hits from package-cache hits with `node scripts/benchmark.mjs`.                          |
| Networks           | `db:5432` is service DNS and internal port. Run `docker compose port api 3000` for the host mapping.                                                 |
| Persistence        | Named volume survives replacement. Inspect it with `docker volume inspect`.                                                                          |
| Health             | Live is process-only. Ready depends on the schema query. Stop the test database and compare both endpoints.                                          |
| Security           | Non-root, read-only, no extra capabilities and no host DB port. Rotate credentials independently of builds.                                          |
| Rollback           | Deploy the previous digest into the same project and confirm readiness plus a known row. Test schema compatibility first.                            |
| CI/CD              | Read-only CI first. Tag workflow validates ancestry, scans, pushes to GHCR and reports a digest.                                                     |
