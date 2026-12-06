# KnowledgeForge AI portfolio kit

## Project description

KnowledgeForge AI is a local, CPU-first RAG workspace for searching and citing evidence from PDF, DOCX, and TXT collections. It combines MiniLM vector search and BM25 keyword search through reciprocal rank fusion, with optional cross-encoder reranking. FastAPI coordinates PostgreSQL, Qdrant, and a host Ollama service. A responsive React and TypeScript interface supports document management, retrieval experiments, cited chat, and repeatable evaluation. The Docker Compose profile serves a trusted local workspace. [Repository](https://github.com/karthikreddy06/KnowledgeForge-AI) · [Architecture](ARCHITECTURE.md) · [Evaluation](EVALUATION.md)

## ATS-friendly resume bullets

- Developed a CPU-first retrieval-augmented generation application with FastAPI, React, TypeScript, PostgreSQL, Qdrant, and Ollama, supporting document ingestion, hybrid retrieval, and source-linked answers.
- Benchmarked BM25, semantic search, reciprocal rank fusion, and cross-encoder reranking over 192 retrieval cases from 48 independently labeled questions. Measured nDCG, recall, latency, coverage, and abstention.
- Built a Docker Compose deployment and automated backend and frontend checks with GitHub Actions. Verified the document-to-citation flow in Chrome and reduced a measured upload payload from 13,922 to 552 bytes with an optional metadata-only response. [Testing and measurements](TESTING.md) · [Published CI run](https://github.com/karthikreddy06/KnowledgeForge-AI/actions/runs/47670684520)

## LinkedIn draft

I built KnowledgeForge AI, a local workspace that turns PDF, DOCX, and TXT collections into searchable evidence. It runs on CPU and lets me compare BM25, vector retrieval, and hybrid ranking in the browser.

I evaluated four configurations against 48 independently labeled questions. On the frozen fixture, hybrid retrieval with reranking reached 0.987 nDCG@5 at about 151 ms mean retrieval time. BM25 reached 0.930 nDCG@5 at about 4 ms. The test also exposed an answerability problem worth measuring separately. A citation can resolve to an authentic excerpt while failing to answer the question.

The repo includes the evaluation data and raw results, browser screenshots, deployment instructions, and a passing published GitHub Actions workflow. The app is designed for a trusted local workspace. [KnowledgeForge AI on GitHub](https://github.com/karthikreddy06/KnowledgeForge-AI)

## GitHub metadata

**Repository description**

CPU-first local RAG workspace using FastAPI, React, PostgreSQL, Qdrant, and Ollama. Hybrid search, cited answers, and reproducible retrieval evaluation.

**Suggested topics**

rag, retrieval-augmented-generation, hybrid-search, information-retrieval, bm25, qdrant, ollama, fastapi, react, typescript, docker-compose, llm-evaluation

## 30-second interview introduction

I built KnowledgeForge AI to search a local document collection and show the source behind each answer. It compares semantic and BM25 retrieval, combines rankings through reciprocal rank fusion, and can rerank candidates using a CPU cross-encoder. The evaluation workspace captures ranking, latency, citation coverage, and whether the system correctly abstains. A Docker Compose profile runs the stack locally with host Ollama.

## Two-minute technical explanation

FastAPI validates uploads, stores originals under stable IDs, and extracts text into overlapping chunks with source positions. Sentence Transformers produces normalized 384-dimensional MiniLM vectors. PostgreSQL records documents, chunks, and the active index generation, while Qdrant stores vectors and supports filtered semantic retrieval. Reindexing stages a new generation before changing the active pointer, so readers can continue using the prior index while a replacement is prepared.

BM25 covers exact and rare terms such as identifiers. Vector search captures semantic similarity. I combine rank positions through reciprocal rank fusion so each method can keep its native score scale. A cross-encoder can then rescore a bounded prefix, improving ranking at a measurable CPU cost.

For chat, Ollama receives an excerpt catalog and returns selected evidence IDs. FastAPI checks the references and uses the original excerpts for the cited response. The client receives progress by server-sent events. The Evaluation Lab uses a fictional 48-question fixture labeled independently of the retriever. It isolates benchmark data, records evidence coverage and abstentions alongside ranking metrics, and exports JSON and CSV for reproduction. [Architecture](ARCHITECTURE.md) · [Benchmark methodology](EVALUATION.md)

## Interview questions and answers

| Question | Answer |
| --- | --- |
| 1. Why use RAG for this application? | Retrieval can use recently changed documents and preserve source links without retraining a model. |
| 2. How do you ingest a file safely? | The API validates file type and size, uses a server-managed path, hashes content for deduplication, and records extraction and chunk metadata. |
| 3. Why use overlapping chunks? | Overlap retains context where text is split. It costs extra indexed text and can introduce redundant results, so it is configurable. |
| 4. What do PostgreSQL and Qdrant each own? | PostgreSQL owns transactional document and conversation records and the active generation pointer. Qdrant handles vector similarity and payload filtering. |
| 5. How does reindexing handle partial failure? | The replacement vectors are staged before the active generation changes. Readers retain the old generation until publication. |
| 6. What does BM25 contribute? | It weights rare terms and exact matches, normalizes for document length, and makes matching compound identifiers useful. |
| 7. Why normalize embeddings? | It makes cosine scoring depend on direction and lets normalized dot products represent cosine similarity. |
| 8. How does reciprocal rank fusion work? | It adds a contribution from each ranked list using a weight divided by a constant plus rank. Raw relevance scores keep their native scales. |
| 9. Why rerank only a prefix? | The cross-encoder jointly evaluates each query-passage pair. Restricting the prefix bounds CPU cost and latency. |
| 10. What does citation validation guarantee? | A selected ID must resolve to an eligible retrieved excerpt and the returned excerpt must match that source. Relevance, sufficiency, and authenticity require their own checks. |
| 11. Why stream with SSE? | Progress and completion flow from server to browser, so a one-way stream fits without a separate WebSocket protocol. |
| 12. How did you prevent evaluation leakage? | The original corpus and evidence labels were frozen independently before running the methods. Evaluation indexes and metrics are kept separate from normal workspace data. |
| 13. How do you interpret nDCG and Recall@5? | Recall@5 measures the fraction of labeled relevant passages retrieved in five positions. nDCG@5 also rewards ranking higher-graded evidence closer to the top. |
| 14. What did the benchmark reveal about the trade-off? | Hybrid reranking produced the highest measured nDCG@5 on the fixture. BM25 had the quickest mean retrieval. Answer sufficiency required its own evaluation. |
| 15. What would you change before serving multiple users? | Add authentication, per-user and per-document authorization, stronger parser isolation, operational controls, and tested recovery and data-retention policies. |

## Key challenges and solutions

| Challenge | Implemented solution |
| --- | --- |
| Combining relevance signals with different scales | Rank-based fusion combines vector and keyword results without rescaling raw scores. |
| Running on local CPU hardware | Lazy model loading, batched embeddings, and optional reranking over a bounded candidate set limit work. |
| Updating two storage systems | A staged vector generation and a PostgreSQL active pointer govern publication and subsequent cleanup. |
| Making citations inspectable | The browser presents exact excerpts and their metadata alongside the selected source reference. |
| Measuring quality as a separate workflow | Frozen evidence labels, isolated evaluation state, and case-level exports make runs comparable. |

## Verified evaluation findings

The original published Meridian benchmark included 48 independently labeled questions and 192 retrieval cases. At K=5, BM25 had a mean retrieval time of 3.90 ms and nDCG of 0.930. Hybrid retrieval with reranking had a mean retrieval time of 150.75 ms and nDCG of 0.987. Each method abstained correctly on one of the two unanswerable questions in its generation sample. The other received an authentic but insufficient excerpt, which is why the project measures evidence coverage and abstention separately from citation validity. The measurements describe this fictional fixture and its runtime conditions. [Frozen JSON results](../evaluation/results/meridian-k5.json) · [Methodology and limitations](EVALUATION.md)

### Phase 4 verification and evaluation

The published baseline passed both the frontend and backend jobs on GitHub Actions. On the unchanged 192-case benchmark, the evidence sufficiency check raised sampled abstention from 1/2 to 2/2 per method. All retrieved rankings and sampled answerable outputs stayed unchanged. On an independently authored holdout, reranked hybrid abstained on 9/11 unanswerable questions, up from 4/11, with the same evidence coverage on the four positive controls. Two unanswerable cases still returned insufficient excerpts. [Phase 4 results](PHASE4.md) [Published CI run](https://github.com/karthikreddy06/KnowledgeForge-AI/actions/runs/47670684520)
