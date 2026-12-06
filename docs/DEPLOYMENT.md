# Local deployment on Linux

Use the [development guide](FRONTEND.md) or run the complete Compose profile. Keep host Ollama bound to 127.0.0.1 and verify `ollama list`. The API and UI containers use Linux host networking to reach the existing loopback services without a second Ollama instance.

```bash
cp -n .env.example .env
./scripts/start.sh
./scripts/stop.sh
```

If development FastAPI already uses port 8000, start Compose with `KF_BACKEND_PORT=8002 ./scripts/start.sh`. The container UI defaults to [127.0.0.1:8080](http://127.0.0.1:8080). The scripts can use existing Docker group access when the current shell has stale supplementary groups. Validate the profile with `docker compose --profile app config --quiet`. Keep Compose database credentials and the database URL aligned.

```mermaid
flowchart TD
    B[Browser] --> N[Nginx loopback 8080]
    N --> A[FastAPI loopback 8000 or override]
    A --> P[(PostgreSQL loopback 5432)]
    A --> Q[(Qdrant loopback 6333)]
    A --> O[Host Ollama loopback 11434]
    P --- PV[postgres_data volume]
    Q --- QV[qdrant_data volume]
    A --- U[backend/data bind mount]
    A --- HF[Shared Hugging Face cache bind mount]
```

The backend image installs CPU-only PyTorch and runs under the caller's numeric UID and GID. Point `KF_HF_CACHE` to the existing cache. Set `HF_HUB_OFFLINE=1` once both weights are present. Nginx disables API proxy buffering so the browser can receive SSE status updates. The named PostgreSQL and Qdrant volumes and bind-mounted uploads persist across a normal stop.

The API applies ordered PostgreSQL revisions inside a transaction and a schema advisory lock. Baseline revision 1 adopts existing Part 1 and 2 tables. The isolated evaluation schema uses the same revision logic. Take and verify a backup before future migrations. See [backup and cleanup](CLEANUP.md) and [security results](TESTING.md).
