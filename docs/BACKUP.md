# Phase 4 backup and isolated restore

The permanent backup lives under `~/backups/knowledgeforge-ai/`. Use the latest verified `closure-*` directory for the final state. The earlier `phase4-*` directory remains available as the isolated restore drill source. Each backup contains `manifest.json`, `postgres.dump`, the Qdrant snapshots and the Git bundle. The directory is private to the workstation account. The two effective environment files and Compose configuration are private deployment records and belong outside Git.

## Capture and integrity

- Capture PostgreSQL with `pg_dump --format=custom` using the configured database account. Capture the database before the verification suites create temporary fixtures.
- List collections on the source Qdrant and create and download a native snapshot of each. Record the exact point counts alongside the filenames.
- Archive the whole `backend/data` directory, including managed uploads, pre-existing files and evaluation history. Archive the deployment sources and copy local environment overrides if present. Capture the effective Compose configuration privately.
- Record counts for documents, chunks, conversations, messages and requests before and after capture. Compare the ordered document/active-generation and chunk ID fingerprints as well. For a backup under concurrent use, quiesce API writers before capturing across PostgreSQL, Qdrant and the filesystem. This drill's fingerprints stayed unchanged during capture.
- Bundle the local branches, tags and remote-tracking branches using `git bundle create`. Tool-owned checkpoint refs and unreachable objects are excluded. Verify the bundle and clone it into a new private directory.
- Verify each payload against `manifest.json` using SHA-256 and the stated size. It also records the file modification time in UTC. Copy this backup to independent storage and repeat checksum verification before any cleanup. The current backup and drill are both on this laptop.

## Isolated restoration procedure

1. Choose a fresh workspace and a PostgreSQL and Qdrant container with unique names and new volumes. Bind them only to loopback and use unused ports. The drill used PostgreSQL 17 on `127.0.0.1:15432` and Qdrant 1.17.1 on `127.0.0.1:16333`. The primary service ports 5432 and 6333 remain distinct. Give the isolated PostgreSQL database a new private password. The PostgreSQL image supports a mounted password file via `POSTGRES_PASSWORD_FILE`.
2. Clone the bundle into the new workspace and compare its HEAD to the backup manifest. Run `git bundle verify` from a Git repository before cloning. Extract `managed-data.tar.gz` into the **drill directory**. It contains a top-level `data/` directory. Leave the source files in place.
3. Restore PostgreSQL into the empty drill database. From a trusted shell with Docker access, run `docker exec -i <isolated-pg-name> pg_restore -U <restore-user> -d <restore-db> --no-owner --no-privileges --exit-on-error < postgres.dump`. Use the role and database you created for the isolated container.
4. For each entry in `qdrant-collections.json`, upload its snapshot to the empty drill Qdrant. For example, use `curl -fsS -F "snapshot=@<snapshot-file>" "http://127.0.0.1:16333/collections/<collection>/snapshots/upload?priority=snapshot&wait=true"`. Check exact point counts after restore. Confirm the destination is isolated before issuing a snapshot upload. [Qdrant snapshot documentation](https://qdrant.tech/documentation/operations/snapshots/)
5. Set the drill application's PostgreSQL and Qdrant URLs to the isolated ports. Set `KF_UPLOAD_DIR` to the restored `data/uploads/managed` directory and choose a separate `KF_EVALUATION_DIR` for the drill. Reuse the existing local Ollama and model caches. Start FastAPI on another free port or exercise it with FastAPI's TestClient.
6. Compare source fingerprints and counts. For every SQL-managed document, recompute SHA-256 of the recovered file and match its stored hash. Use a known document to verify retrieval, optional reranking, a local Ollama answer and the source excerpt in the restored chunk. Stop the drill services when done. Their volumes and files are retained.

## Observed verification

All five Qdrant snapshots restored with matching point counts. PostgreSQL restored with matching row counts and document, active-generation and chunk ID fingerprints. Each managed file matched its stored SHA-256. The restored application passed its health check and returned a verified, stored citation through hybrid retrieval, reranking and host Ollama against the restored fictional corpus. No restore was applied to the running application.
