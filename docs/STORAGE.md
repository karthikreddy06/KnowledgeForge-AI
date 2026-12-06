# Storage and cleanup readiness

These are read-only Phase 4 observations. Filesystem sizes use `du` and Docker sizes use daemon accounting, which handles shared image layers separately. Rounded values can differ from physically reclaimable bytes.

| Resource | Location or scope | Measured size | Ownership | Removal decision and recovery |
| --- | --- | ---: | --- | --- |
| Python virtual environment | `backend/.venv` | 1.6 GiB | Project | Recreatable after approval. Reinstall the CPU Torch wheel and repository requirements in a new venv. |
| Frontend dependencies | `frontend/node_modules` | 312 MiB | Project | Recreate with `npm ci`. |
| Build and test artifacts | `frontend/dist`, frontend test results, Python/JUnit caches | 1.4 MiB dist, about 80 KiB observed caches/results | Project | Rebuild with npm and rerun tests. Keep tracked benchmark exports and screenshots. |
| Project temporary files | Identified KnowledgeForge paths in `/tmp` | About 61 MiB at inspection | Project or tools | Review individually. Permanent backup lives outside `/tmp`. |
| Application Docker layers | `knowledgeforge-backend:local`, `knowledgeforge-frontend:local` | About 2.10 GB of unique layers at inspection | Project | Candidate after approval and if Compose is not needed. Rebuild the images from source. |
| Base images and build cache | Docker image store and BuildKit cache | 5.219 GB all images with layer overlap, 2.545 GB build cache before Phase 4 rebuild | Shared or mixed | Excluded from the recovery estimate. Avoid global prune commands. |
| Running project container filesystems | Four source Compose containers | About 2 MB observed writable layers | Project | Stop when appropriate. Recreate through Compose while retaining volumes. |
| Source PostgreSQL volume | `knowledgeforge-ai_postgres_data` | 67.83 MB | Project data | Retain. Restore from the verified custom dump into a new database if needed. |
| Source Qdrant volume | `knowledgeforge-ai_qdrant_data` | 1.102 GB | Project data | Retain. Restore individual collections from the verified snapshots. |
| Uploads and evaluation state | `backend/data` | 732 KiB before final checks | Project data | Retain. Included in the managed-data archive. |
| Hugging Face weights | `~/.cache/huggingface` | 176 MiB | Shared user cache | Retain by default. Models can be fetched again by model ID if needed. |
| Ollama model | Host Ollama store, as reported by `ollama list` | 1.3 GB | Shared host model | Retain. A deliberate later reinstallation would use the same installed model tag. |
| npm cache | `~/.npm` | 512 MiB | Shared user cache | Excluded. npm can populate its cache from the lockfile. |
| pip cache | `~/.cache/pip` | 360 MiB | Shared user cache | Excluded. Recreate local environments from package indexes. |
| Permanent backup and drill | `~/backups/knowledgeforge-ai/` and the dedicated drill volumes | See backup manifest. Drill volumes are independent of production. | Private project backups | Keep the payloads, checksums and drill records. |

Approximately **1.9 GiB** of project dependencies and build artifacts is reproducible. If the application containers can be stopped and their unique images rebuilt later, the estimated total rises to **about 3.85 GiB**. This excludes volumes, uploaded documents, backups, shared caches, models and uncertain build-cache ownership. No cleanup was performed. See [backup verification](BACKUP.md) and the [future cleanup plan](CLEANUP.md).
