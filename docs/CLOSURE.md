# Closure and cleanup handoff

This is the final inventory for the local KnowledgeForge AI workspace. The application is complete for its documented single-user, loopback deployment. The final checks exercised all eight routes, health and upload/search/chat flows, evaluation and exports, and the existing production build. This pass leaves the measured retrieval and generation code unchanged. The frozen benchmark and the known evidence limitations remain documented in [Phase 4 verification](PHASE4.md).

The published Phase 4 commit used for this closeout was `1bda97d5ab0b0769701125d8415f33b8fd452552`. Its [GitHub Actions run](https://github.com/karthikreddy06/KnowledgeForge-AI/actions/runs/47671975800) passed. Check the [main branch and Actions list](https://github.com/karthikreddy06/KnowledgeForge-AI/actions?query=branch%3Amain) for the closure commit. The dated `closure-*` backup under `~/backups/knowledgeforge-ai/` carries the final Git references and its own manifest. See [restoration steps](BACKUP.md).

## Resource inventory

Sizes below are rounded. Docker image disk accounting counts shared layers. The per-image unique figures are used in the reclaim estimate.

| Resource and exact scope | Observed size | Ownership and recovery |
| --- | ---: | --- |
| `backend/.venv` | 1.51 GiB allocated | Project dependencies. Recreate with the documented CPU PyTorch install and requirements. |
| `frontend/node_modules` | 311 MiB allocated | Project dependencies. Recreate with `npm ci`. |
| `frontend/dist`, `frontend/test-results`, `.pytest_cache`, `.ruff_cache` | 1.38 MiB combined | Project build and tests. Regenerate with the normal build/test commands. |
| `knowledgeforge-backend:local`, `knowledgeforge-frontend:local` | 2.065 GB and 30.5 MB unique layers | Project images. Rebuild with Compose. Shared base images and mixed BuildKit cache are excluded. |
| `knowledgeforge-ai-backend-1`, `knowledgeforge-ai-frontend-1`, `knowledgeforge-ai-postgres-1`, `knowledgeforge-ai-qdrant-1` | About 2 MB writable layers | Running Compose project containers. The API and UI use host networking on loopback. Compose can recreate these containers. |
| `knowledgeforge-ai_default` | Virtual network | Project bridge used by the backing services. Compose can recreate it. |
| `knowledgeforge-ai_postgres_data`, `knowledgeforge-ai_qdrant_data` | 69 MB and 1.76 GB | Primary application data. Keep pending an independent backup and approval. |
| `kf-pg-restore-zikkbh`, `kf-qdrant-restore-zikkbh` | About 1.86 MB combined container layers, 50.76 MB and 1.10 GB separately in same-named volumes | Stopped verification drill. Recreate from the Phase 4 backup if approved for removal. The default Docker bridge is shared. |
| `backend/data` | About 1.4 MiB before final test activity | Uploaded files and local evaluation state. Keep with both databases until the backup is confirmed off-device. |
| `~/.cache/huggingface/hub/models--sentence-transformers--all-MiniLM-L6-v2` and `~/.cache/huggingface/hub/models--cross-encoder--ms-marco-MiniLM-L6-v2` | About 88 MiB each | Shared Hugging Face model snapshots. Keep available for other projects and offline operation. |
| Ollama `llama3.2:1b`, expected default path `/usr/share/ollama/.ollama/models` under the `ollama` service account | 1.3 GB reported by Ollama | Shared local model. Keep the model and service. The service-owned model directory was not readable for independent disk measurement. |
| `~/.cache/pip` and `~/.npm` | 360 MiB and 512 MiB | Shared package caches. Keep. |
| `/tmp/knowledgeforge-audit.660dUL`, `/tmp/knowledgeforge-captures.hIkYTe`, `/tmp/knowledgeforge-vite-dry.W6CNDS` | About 52.5 MiB combined | Project audit tooling and captures. Review individual paths against the permanent backup before approving removal. |
| `/tmp/knowledgeforge-final-backup.B3T1hv`, `/tmp/knowledgeforge-git-backup.Q6R0u8` | About 8.6 MiB combined | Older local verification copies. Keep until the permanent backup has a verified independent copy. |
| Native Uvicorn on `127.0.0.1:8000` and project Vite on `127.0.0.1:5173` | About 792 MiB and 147 MiB RSS respectively at inspection | Running development processes. Stop only after verifying the command and repository working directory. Container listeners on 8002 and 8080 are managed by Compose. |
| Permanent backup and restore drill | `~/backups/knowledgeforge-ai/` | See each manifest | Private data and retained evidence. Keep. |

The workspace dependencies and build/test files account for roughly **1.81 GiB**. Including the two unique application image layers adds roughly **1.95 GiB**, for **about 3.76 GiB** of identified reproducible storage. Shared caches, volumes, uploads, permanent backups, the repository and mixed Docker build cache are outside that estimate.

## Commands for an approved cleanup window

These examples are for a later window. First verify a second backup copy on an independent device and confirm which resources are approved for removal. Run the project commands from the KnowledgeForge checkout.

Inspect current listeners before stopping the native processes because PIDs can change:

```bash
ss -ltnp | grep -E ':(5173|8000)[[:space:]]'
ps -p 139965,69722 -o pid,args
readlink /proc/139965/cwd /proc/69722/cwd
# Only if the process identities still match this checkout:
kill -TERM 139965 69722
```

Remove the Compose project's containers and network while preserving both primary volumes, and remove only the two named application images if approved:

```bash
sg docker -c 'docker compose --profile app down'
sg docker -c 'docker image rm knowledgeforge-frontend:local knowledgeforge-backend:local'
```

Remove only the reproducible project directories after stopping the native processes:

```bash
cd /home/harsha/projects/knowledgeforge-ai
rm -r -- backend/.venv frontend/node_modules frontend/dist frontend/test-results .pytest_cache .ruff_cache
```

After reviewing these exact audit work directories and confirming no running task uses them, they are also candidates for approved removal:

```bash
rm -r -- /tmp/knowledgeforge-audit.660dUL /tmp/knowledgeforge-captures.hIkYTe /tmp/knowledgeforge-vite-dry.W6CNDS
```

The following are a distinct decision because they remove application data or the retained restore drill. Require approval for these exact resources and verify backup and recovery first:

```bash
# Only after a separate decision to remove the retained drill:
sg docker -c 'docker container rm kf-pg-restore-zikkbh kf-qdrant-restore-zikkbh'
sg docker -c 'docker volume rm kf-pg-restore-zikkbh kf-qdrant-restore-zikkbh'
# Only after approval to retire primary data and after Compose down:
sg docker -c 'docker volume rm knowledgeforge-ai_postgres_data knowledgeforge-ai_qdrant_data'
```

Preserve the checkout, `backend/data`, permanent backups, shared package and model caches, Ubuntu, system Python, Git, VS Code, the Codex extension, Antigravity, Node.js/NVM, npm, Docker Engine, Docker Compose, Ollama, personal files and all other projects.
