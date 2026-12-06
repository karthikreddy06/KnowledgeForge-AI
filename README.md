# KnowledgeForge AI

**Enterprise Knowledge Intelligence** · Local, CPU-first retrieval and evidence-backed chat.

Knowledge gets buried in documents, and plausible answers are costly to verify. KnowledgeForge turns a local collection of PDF, DOCX and TXT files into a searchable workspace. Users can compare vector and keyword retrieval, obtain answers assembled from cited source excerpts, and inspect performance against independent evidence labels.

![KnowledgeForge AI overview with real activity and service checks](docs/screenshots/overview.webp)

## Features

- Upload, preview, reindex and delete documents with content-hash deduplication.
- Search with MiniLM vector embeddings, BM25, or hybrid weighted reciprocal rank fusion. Enable the CPU cross-encoder for candidate reranking.
- Ask questions through host-based Ollama. The server validates selected evidence IDs and renders exact source excerpts with editable local settings and persistent conversations.
- Compare four retrieval configurations in the Evaluation Lab. Inspect rankings, ground truth and generation outcomes, then export JSON or CSV.
- Review local service health and live query analytics in a responsive React workspace with light and dark themes.

## Architecture

React, TypeScript, Vite, TanStack Query and Recharts provide the UI. FastAPI and SQLAlchemy coordinate PostgreSQL, Qdrant, Sentence Transformers and host Ollama. PostgreSQL holds files' metadata, chunks, conversations and the active-generation pointer. Qdrant stores normalized 384-dimensional vectors. The local Compose profile serves the app through Nginx and reuses the host model cache. [Architecture and sequence diagrams](docs/ARCHITECTURE.md)

```mermaid
flowchart LR
    Browser[React workspace] --> API[FastAPI]
    API --> SQL[(PostgreSQL)]
    API --> Vector[(Qdrant)]
    API --> Models[CPU MiniLM and local Ollama]
    API --> Lab[Isolated evaluation corpus and reports]
```

Semantic retrieval uses cosine scoring, while BM25 matches identifier tokens and text. RRF combines their ranked result lists. The cross-encoder rescores a bounded candidate prefix. Chat sends excerpt candidates to Ollama as untrusted evidence, accepts structured selection IDs, validates them and then assembles the answer from exact excerpts. Reference validity and factual entailment are separate properties.

## Observed benchmark

The frozen fictional fixture has 12 documents and 48 independently labeled questions. The completed Top-5 benchmark ran 192 retrieval cases and sampled generation on 16 questions per configuration.

| Configuration | P@5 | R@5 | Hit@5 | MRR@5 | nDCG@5 | Retrieval mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Semantic vector | 0.271 | 0.956 | 0.976 | 0.917 | 0.912 | 47.72 ms |
| BM25 keyword | 0.267 | 0.952 | 0.976 | 0.946 | 0.930 | 3.90 ms |
| Hybrid RRF | 0.276 | 0.976 | 0.976 | 0.912 | 0.916 | 22.49 ms |
| Hybrid + reranker | 0.286 | 1.000 | 1.000 | 0.988 | 0.987 | 150.75 ms |

Every checked reference resolved in the original run, while only one of two sampled unanswerable questions abstained per method. Phase 4 raised that to two of two on the same sample and improved independent holdout abstention from 4/11 to 9/11 with reranking. Retrieved rankings and sampled answerable outputs stayed unchanged on the frozen run. [Methodology](docs/EVALUATION.md) · [JSON](evaluation/results/meridian-k5.json) · [CSV](evaluation/results/meridian-k5.csv)

## Run locally

On Linux with Docker Compose and host Ollama, ensure `llama3.2:1b` is available and listening on loopback.

```bash
cp -n .env.example .env
./scripts/start.sh
```

Open [the Compose workspace](http://127.0.0.1:8080) and [Swagger](http://127.0.0.1:8000/docs). Stop with `./scripts/stop.sh`. For non-container development, install a CPU PyTorch build in the local Python 3.12 environment before installing backend requirements. Start the backing services with `docker compose up -d --wait postgres qdrant`, run `backend/.venv/bin/python -m uvicorn backend.main:app`, and use `npm --prefix frontend ci` followed by `npm --prefix frontend run dev` in another terminal. [Deployment guide](docs/DEPLOYMENT.md) · [API reference](docs/API.md) · [Frontend guide](docs/FRONTEND.md)

```bash
backend/.venv/bin/python -m pytest -q
HF_HUB_OFFLINE=1 backend/.venv/bin/python -m pytest --live -q
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

Live tests require PostgreSQL, Qdrant, Ollama and cached models. The Chrome workflow requires an installed Chrome browser. [Testing and security record](docs/TESTING.md)

## Application screenshots

| AI Chat with citations | Knowledge Base |
| --- | --- |
| ![Validated cited answer and source excerpt](docs/screenshots/ai-chat-citations.webp) | ![Indexed fictional documents](docs/screenshots/knowledge-base.webp) |
| **Search Playground** | **Evaluation Lab** |
| ![Semantic, BM25 and hybrid search results](docs/screenshots/search-playground.webp) | ![Actual four-method benchmark and exports](docs/screenshots/evaluation-lab.webp) |
| **Analytics** | **Dark mode** |
| ![Recorded local query and latency analytics](docs/screenshots/analytics.webp) | ![Workspace overview in dark mode](docs/screenshots/dark-mode.webp) |

## Limitations and future work

Scanned PDFs require OCR before uploading. Chat returns extractive answers, and validated text is released after evidence selection. Source authenticity and factual entailment still require judgment. The benchmark is small and fictional. Authentication, per-user authorization and parser isolation would be prerequisites for public deployment. Future work includes external OCR integration, broader independent benchmarks and improved abstention for semantically related but insufficient evidence.

[Backup procedure](docs/CLEANUP.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Interview preparation](docs/INTERVIEW_PREPARATION.md) · [Project progress](docs/PROGRESS.md)

For post-publication verification, backup restoration and storage measurements, see [Phase 4 verification](docs/PHASE4.md), [Backup](docs/BACKUP.md) and [Storage](docs/STORAGE.md).

[Final closure and local cleanup handoff](docs/CLOSURE.md)
