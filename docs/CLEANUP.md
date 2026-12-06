# Backup and cleanup plan

Use the [closure inventory and scoped commands](CLOSURE.md) for current measurements and exact resources. The earlier measurements below describe the original development handoff.

Perform cleanup only after publication is approved and backups pass a restore drill. These are instructions for a later maintenance window. Existing legacy uploads are outside managed storage and require their own backup if you need them.

## Verify backups

1. Stop API writers while leaving PostgreSQL and Qdrant available. Stop the development Uvicorn process if running, and stop only Compose frontend/backend with `docker compose --profile app stop frontend backend`.
2. Create a private backup directory outside the Git checkout. Export PostgreSQL with `docker compose exec -T postgres pg_dump -U knowledgeforge -d knowledgeforge -Fc > postgres.dump`. Use your configured DB account and name. The dump includes evaluation schemas in that database.
3. Create a Qdrant snapshot for the managed collection. Use the collection's snapshots API, record its returned filename, and download the returned snapshot from the same collection. Repeat for any evaluation collection you want to preserve or allow the fixture to rebuild on first run.
4. Archive the managed upload directory, benchmark history and any legacy uploads needed for restore. Keep a private copy of the local environment configuration. Record versions and the selected Qdrant collection names separately.
5. Generate checksums with `sha256sum postgres.dump *.snapshot *.tar.gz > SHA256SUMS`. Validate copied files with `sha256sum -c SHA256SUMS`. Check PostgreSQL's archive with `pg_restore -l postgres.dump` and archive member lists with `tar -tzf managed-data.tar.gz`.
6. Restore into a disposable database and a separate Qdrant collection and upload directory. Verify a known document, its chunk count, a search, a prior citation snapshot and a new chat. Keep the original checkout and volumes until the restore is confirmed. Save and verify a second external copy.
7. Check that repository files exist in the intended local commit and, after approved publication, the GitHub branch. For offline Git backup, `git bundle create knowledgeforge.bundle main` and `git bundle verify knowledgeforge.bundle` create and validate a branch bundle without publishing tool snapshot refs.

## Resources and safe removal later

Measured sizes are approximate and machine-dependent.

| Resource | Observed before final builds | Ownership and action |
| --- | ---: | --- |
| `backend/.venv` | 1.5 GiB | Project-only. After backup, remove that exact folder with `rm -r -- backend/.venv`. |
| `frontend/node_modules` | 314 MiB | Project-only. Remove with `rm -r -- frontend/node_modules` and recreate with npm ci. |
| `frontend/dist` | 1.3 MiB | Generated. Remove this exact folder if you no longer need build preview. |
| `backend/data` | 36 KiB before evaluation reports | Contains uploads and run history. Preserve and back up before any manual removal. |
| PostgreSQL Compose volume | 47.4 MiB | Project volume. After verifying its backup, identify its exact name with `docker volume ls`. |
| Qdrant Compose volume | 712 KiB before benchmark | Project volume. Back up the collections before considering volume removal. |
| Hugging Face cache | 176 MiB | Shared. Review other projects' use before removing even individual checkpoints. |
| Ollama model | about 1.3 GB | Shared host installation. Keep the model unless it is explicitly identified for removal after checking other uses. |
| Python package cache | 341 MiB | Shared user cache. Keep by default. |
| Tool snapshots and Git objects | about 569 MiB before the final commits | Contains local tool state. Preserve the repository directory and avoid rewriting or mirroring its private refs. |

To stop project containers without deleting storage, use `./scripts/stop.sh`. When ready to remove the project containers and network after backup verification, use `docker compose --profile app down` without the volume-removal flag. To remove verified project volumes, specify their exact names individually with `docker volume rm <verified-project-volume>`. Avoid blanket Docker pruning, global cache deletion and recursive commands outside the project.

Preserve Ubuntu system Python, Git, VS Code, personal files, unrelated projects and shared tools. Review individually named temporary files from browser captures, tests and audit runs before removing them.
