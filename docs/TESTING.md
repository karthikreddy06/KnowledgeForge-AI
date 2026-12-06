# Testing, performance and security

## Test commands and observed results

| Check | Command | Observed |
| --- | --- | --- |
| Backend lint | `backend/.venv/bin/python -m ruff check backend tests scripts` | Passed |
| Backend unit suite | `backend/.venv/bin/python -m pytest -q` | 21 passed, 13 live cases skipped |
| Backend live suite | `HF_HUB_OFFLINE=1 backend/.venv/bin/python -m pytest --live -q` | 34 passed in 26.82 seconds |
| Frontend unit and component tests | `npm --prefix frontend test` | 13 passed |
| ESLint and TypeScript | `npm --prefix frontend run lint` and `npm --prefix frontend run typecheck` | Passed |
| Production frontend build | `npm --prefix frontend run build` | Passed |
| Chrome | `npm --prefix frontend run test:e2e` | 5 passed in 29.3 seconds |
| Dependency consistency | `backend/.venv/bin/python -m pip check` | No broken requirements |

Live cases exercise PostgreSQL, Qdrant, installed models and host Ollama. They verify all eight routes, upload validation, deduplication, reindexing, deletion, three search modes, reranking, SSE, citation interaction, conversation persistence, analytics, local model failure, evaluation rankings, exports and corpus isolation. The live backend suite's warning was from the deliberately unreachable Qdrant test. The CI workflow installs only the lightweight Python dependencies and runs lint and ordinary unit/build checks. The published Phase 4 commit passed both [GitHub Actions jobs](https://github.com/karthikreddy06/KnowledgeForge-AI/actions/runs/47671975800).

## Measured performance

- A fictional text upload produced 16 indexed chunks. The original HTTP response measured 13,922 bytes. The optional metadata-only response used by the browser measured 552 bytes, a 96.0% reduction. Three warm alternating full/compact requests measured median total times of 1014.47 and 864.48 ms respectively. Those small-sample timings include indexing and system load, and are not standalone serialization timings.
- The warmed native API process used approximately 866 MiB RSS after retrieval and reranking. This is a single process observation and excludes Ollama, PostgreSQL, Qdrant and the browser. No additional models were introduced.
- The app retains lazy CPU model loading, embedding batches of 16, reranking batches of 8 and 2 PyTorch threads by default. The benchmark holds these settings fixed and records setup separately. Retrieval measurements, candidate limits and generation trade-offs are documented in [Evaluation](EVALUATION.md).
- PostgreSQL remains authoritative for active generations and corpus revisions. Qdrant receives a bounded candidate query and BM25 rebuilds only after a corpus revision change. Models load lazily and prompts use a conservative bounded excerpt budget. No index or model changes were applied based on an unrepresentative small database.
- Vite reported 102.49 kB gzip for the entry JavaScript, 4.84 kB gzip for the evaluation route, and separately loaded the 118.24 kB gzip shared chart code. Evaluation polling runs only for active jobs. Large report downloads are explicit.

## Security findings and fixes

| Area | Outcome |
| --- | --- |
| File size, format and path safety | Exact upload and multipart limits, extension and content checks, UUID-derived storage names and basename handling. Tests cover malformed documents and duplicate/concurrent uploads. PDF and DOCX parsers are still in-process. |
| SQL and consistency | SQLAlchemy binds runtime values. Advisory lock function names are fixed choices. Tests cover concurrent deduplication, failed indexing recovery and deferred deletion. |
| Browser and CORS | Explicit CORS origins, loopback listeners, cross-origin unsafe-write rejection, and production proxy headers. The origin guard does not authenticate clients and deliberately allows local command-line clients. |
| Prompt and citation safety | Sources are treated as untrusted. The backend validates model-selected IDs and exact excerpts. Reference validity does not establish entailment. Existing tests cover instruction-like uploads and invalid references. |
| Markdown and asset loading | React Markdown leaves uploaded HTML inert and suppresses untrusted links and remote images. Known citation IDs can open source evidence. |
| Timeouts and errors | Bounded PostgreSQL and Qdrant connections, Ollama request timeout, explicit service failure handling and interrupted evaluation recovery. |
| Secrets and publication | Local secrets, data and binaries are ignored. Default Compose credentials are for loopback development. The candidate branch showed no confirmed secret signatures. Local tool snapshot refs and dangling objects are excluded from the publication branch. |

The initial npm scan reported two critical and one moderate Vitest development-tool findings, including GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8, GHSA-5gmw-xhrv-c9v3 and GHSA-85c8-ppgw-ccpr. After updating to Vitest 5.1.2, the full npm audit reported zero findings. The Python audit initially reported overlapping advisories for pip, setuptools and filelock. After updating all three, the installed-path scan reported no known vulnerabilities in indexed packages. It skipped the exact `torch 2.15.0+cpu` wheel. A separate OSV query found no advisories for upstream PyPI Torch 2.15.0. These checks do not cover every transitive operating-system or container-image component.

The deployment is for a trusted local operator. Public exposure would require authentication, authorization, per-user document isolation, parser isolation and operational hardening.

## Compose verification

Both application images built successfully. `KF_BACKEND_PORT=8002 HF_HUB_OFFLINE=1 ./scripts/start.sh` started the complete profile beside the native development API. The Nginx proxy returned a healthy service response, rejected a foreign-origin upload, and served a real upload → hybrid rerank → SSE → verified citation flow. The document, chunk ID and citation snapshot remained available after restarting API and UI containers. Docker reported about 452.4 MiB backend and 10.82 MiB frontend memory after that smoke test, excluding the other services. This container measurement and the native RSS above are different measurements. Chrome rendered the saved 192-case report from the built frontend, and the container reported PyTorch 2.15.0+cpu with CUDA unavailable.
