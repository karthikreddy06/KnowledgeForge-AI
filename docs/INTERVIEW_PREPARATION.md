# Technical interview preparation

## 30-second introduction

I built KnowledgeForge AI, a local RAG workspace that makes PDF, DOCX and TXT documents searchable and lets users inspect the source behind an answer. It combines MiniLM vector search and BM25 with reciprocal rank fusion and optional CPU reranking. I evaluated four retrieval configurations over 48 independently labeled fictional questions and exposed the results, evidence coverage and latency in the same React app.

## Two-minute technical explanation

FastAPI validates an upload, hashes its bytes for deduplication, extracts text and stores the original under a UUID. It splits the text into bounded, overlapping chunks with source offsets. A lazily loaded Sentence Transformers model batches embeddings on CPU. Qdrant stages the vectors while PostgreSQL records the active generation. Publishing the generation last keeps older indexes queryable during a reindex.

A query can use cosine similarity, BM25 identifier matching or both. Hybrid mode combines their ranks with RRF, which avoids calibrating incompatible raw scores. A cross-encoder optionally reranks a small prefix. For chat, Ollama receives an excerpt catalog and returns IDs. The backend verifies those IDs and renders exact source excerpts and clickable citations. It streams status while processing and releases validated text afterward.

On the fixture, BM25 averaged 3.90 ms retrieval and 0.930 nDCG@5. Reranked hybrid averaged 150.75 ms and 0.987 nDCG@5. One sampled unanswerable question still received a valid but insufficient excerpt per method. This is why the benchmark reports abstention and evidence coverage separately from reference validity.

## Five-minute architecture explanation

1. **Client and deployment.** React uses TanStack Query for server state, document uploads and settings. FastAPI sits behind Vite for development or Nginx for the local Compose profile. The Linux container profile uses loopback to reach the host's existing Ollama and shares the Hugging Face cache.
2. **Corpus lifecycle.** PostgreSQL stores files' metadata, chunks and active generation pointers. Qdrant stores 384-dimensional vectors. New generations are staged before publication, searches filter to active generations, and old points are removed by deferred cleanup. This handles reindex and deletion across two stores without implying a distributed SQL transaction.
3. **Retrieval and performance.** Cosine handles semantic proximity and BM25 handles exact text. Weighted RRF uses ranks. A lazy cross-encoder evaluates pairs only within the configured candidate prefix. The laptop benchmark showed a speed versus nDCG trade-off. Upload now has an optional metadata-only response for the browser that still preserves previews and legacy responses.
4. **Answer safety.** Documents are untrusted data. The prompt instructs the model to select from evidence IDs, and the application validates membership and exact excerpt consistency. It renders sources without executing uploaded instructions or Markdown HTML. Structural verification cannot prove relevance or factual truth.
5. **Evaluation and operating limits.** The dataset and graded labels were created before benchmarking. The runner uses a separate SQL schema and Qdrant collection and exports case-level reports. The browser exposes the failure cases. The system is local and single-workspace, OCR stays external, and exposing it publicly would require authentication, authorization and hardened parsing.

## Likely questions

| Question | Concise answer |
| --- | --- |
| Why use RAG instead of fine-tuning? | RAG retrieves current local documents, supports updates without retraining and lets the UI show provenance. Fine-tuning would change behavior without providing source attribution on its own. |
| What is an embedding? | A learned numerical representation of text. Similar meaning tends to be close in the embedding space. MiniLM outputs 384 dimensions here. |
| Why use cosine similarity? | It compares direction. With normalized vectors the dot product is equivalent to cosine, and magnitude does not rank the passages. |
| Why Qdrant and PostgreSQL? | Qdrant performs vector similarity and payload filtering. PostgreSQL stores transactional document, chunk, conversation and metric records. |
| Explain BM25. | It weights rarer query terms, saturates repeated term frequency and normalizes for document length. Intact identifier tokens are preserved in this implementation. |
| What is RRF? | For each method, a result contributes a weight divided by a rank constant plus its rank. Adding those contributions fuses results without combining incompatible scores. |
| Why rerank? | A cross-encoder jointly evaluates query and passage and can improve ordering. It costs additional CPU work for every candidate, so it is limited and optional. |
| Why chunking and overlap? | Chunks fit model context and give precise citations. Overlap retains context at boundaries but increases indexed text and can retrieve redundant excerpts. |
| What is verified in a citation? | Selected IDs must belong to the retrieval catalog and point to exact source text. That is provenance validation, with entailment and answer completeness left as separate questions. |
| How do you reduce hallucinations? | Use a bounded evidence catalog, constrain Ollama to evidence IDs, validate selected IDs and display extractive text. Abstain when evidence cannot be verified. |
| Precision versus recall? | Precision asks how many of K results are relevant. Recall asks how many of the relevant passages were found. A higher K can raise recall while reducing precision. |
| MRR versus nDCG? | MRR rewards the first correct result. nDCG scores the whole ranking with graded relevance and a position discount. |
| Why SSE? | The response direction is server to client. SSE carries status and verified output over one HTTP request without a WebSocket service. |
| What did Docker simplify? | Compose starts persistent databases and a reproducible CPU API/UI stack. Host networking keeps existing local Ollama and its model in place on Linux. |
| What would you change for public deployment? | Add identity and per-user document authorization, resource limits and parser isolation, a hardened network boundary and tested backup/restore automation. |
| What was the key failure from the evaluation? | A valid excerpt answered an adjacent fact for an unanswerable query. The result showed why we need separate measures for citation validity, coverage and abstention. |

## Resume bullet points

- Built a CPU-only RAG workspace with FastAPI, React, PostgreSQL and Qdrant, integrating local Ollama, document lifecycle management and verifiable source excerpts.
- Implemented semantic and BM25 retrieval, weighted reciprocal rank fusion and MiniLM reranking, then benchmarked four configurations across 192 cases from 48 independently labeled questions.
- Implemented isolated benchmark history and exports, browser-verified ingestion-to-citation workflows, and a metadata-only upload response that reduced the measured payload from 13,922 to 552 bytes.
