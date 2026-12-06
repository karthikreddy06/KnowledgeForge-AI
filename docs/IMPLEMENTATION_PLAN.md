# Part 1 backend implementation

## Architecture

| Layer | Responsibility |
| --- | --- |
| FastAPI and Pydantic | Request validation, OpenAPI, document and conversation APIs, server-sent events |
| Ingestion | Validate up to 10 MB, fingerprint by SHA-256, parse PDF/DOCX/UTF-8 text, clean, split with overlap, embed in batches, publish the index |
| PostgreSQL and SQLAlchemy | Documents, chunks, conversations, messages, citation snapshots, query history, phase timings, runtime settings and deferred cleanup |
| Qdrant | 384-dimensional cosine vectors filtered by the active index generations for the selected documents |
| Retrieval | Semantic search, BM25 using an in-memory index rebuilt on corpus changes, weighted reciprocal rank fusion and optional MiniLM cross-encoder reranking |
| Chat | Retrieve current evidence, bound the prompt and conversation history, stream an evidence-selection request to Ollama, validate the selected references and render cited excerpts |

PostgreSQL is the source of truth for which index generation is active. Reindexing stages new vectors before publishing chunks and the active generation together. Searches continue using the previous generation until publication. Deletion removes a document from search immediately and schedules physical cleanup of its vectors and managed file. Cleanup retries on startup. Retry a failed or interrupted upload with the reindex endpoint using its original document ID.

The BM25 index rebuilds on its first keyword query after startup or a corpus change. It retains term frequencies and postings in memory, which suits the intended local corpus. Redis adds an extra service without a dependency in this design.

Ollama selects evidence from the current retrieval results. The application validates source IDs and renders exact excerpts with numbered citations. It omits common prompt-like directives and citation markers from candidate evidence. Conversation history provides context for follow-up retrieval and is ineligible as a citation source.

## Start locally

Run from the repository root. The existing virtual environment is sufficient on this workstation. Run the install commands when setting up a new one or installing missing requirements.

```bash
cp -n .env.example .env
backend/.venv/bin/python -m pip install --index-url https://download.pytorch.org/whl/cpu 'torch>=2.6,<3'
backend/.venv/bin/python -m pip install -r backend/requirements-dev.txt
docker compose up -d --wait postgres qdrant
ollama list
backend/.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

If a shell predates its Docker group assignment, start Compose with `sg docker -c 'docker compose up -d --wait postgres qdrant'`. Start Ollama with `ollama serve` in a separate terminal if its service is down. The configured default is `llama3.2:1b`, which is already installed on this workstation.

The first ingestion and reranking requests lazily load the public [embedding model](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [cross-encoder](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2). After the models are cached, set `HF_HUB_OFFLINE=1` to use the cache. CPU inference uses two PyTorch threads and small batches by default. Use `KF_RERANK_ENABLED=false` before the first run or change the persisted setting via `PATCH /settings` to reduce latency.

PostgreSQL and Qdrant use named volumes, and their published ports bind to loopback. The backend and its APIs are for a trusted local user. Create a fresh PostgreSQL database and Qdrant collection for separate workspaces. Changing the embedding model requires reindexing the corpus with the same model and a compatible 384-dimensional collection.

## Verify locally

```bash
curl -fsS http://127.0.0.1:8000/health
curl -fsS -F file=@samples/alderspan/relay-operations.txt http://127.0.0.1:8000/documents/upload
curl -fsS -H 'Content-Type: application/json' \
  -d '{"query":"What is the emergency access code for the Alder Relay?"}' \
  http://127.0.0.1:8000/chat
backend/.venv/bin/python -m pytest -q
HF_HUB_OFFLINE=1 backend/.venv/bin/python -m pytest --live -q
```

The sample files are fictional. Reuploading the same bytes returns HTTP 409 and the existing document ID. The live suite creates a disposable PostgreSQL schema, Qdrant collection and upload directory. It exercises the installed models and services. Omit `HF_HUB_OFFLINE=1` if the model weights still need to be fetched.

See [API reference](API.md) for request and response details and [progress](PROGRESS.md) for verified results and remaining work.
