# KnowledgeForge AI API reference

The local base URL is `http://127.0.0.1:8000`. `GET /docs` opens Swagger UI, `GET /redoc` opens ReDoc and `GET /openapi.json` serves the schema. Requests use JSON except document upload. IDs are UUIDs.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Service welcome response |
| GET | `/health` | PostgreSQL, Qdrant and configured Ollama model readiness. Returns 503 when degraded |
| POST | `/documents/upload` | Upload one multipart `file`. Returns metadata, cleaned text and chunks after indexing |
| GET | `/documents` | List document metadata with `offset` and `limit` |
| GET | `/documents/{document_id}` | Get metadata, state and any indexing error |
| GET | `/documents/{document_id}/preview` | Page through chunks with `offset` and `limit`. Includes chunk IDs, page numbers, offsets and `next_offset` |
| POST | `/documents/{document_id}/reindex` | Reparse, rechunk and index the managed file using current settings |
| DELETE | `/documents/{document_id}` | Delete the document from search and schedule file/vector cleanup. Returns 204 |
| POST | `/search/semantic` | Search Qdrant using a query embedding |
| POST | `/search/keyword` | Search BM25 and match exact terms including identifier tokens |
| POST | `/search/hybrid` | Combine semantic and BM25 ranks using weighted reciprocal rank fusion |
| POST | `/chat` | Retrieve current evidence and return a persisted answer with citations and timings |
| POST | `/chat/stream` | Send status, verified answer segments and the persisted result over SSE |
| POST | `/conversations` | Create a conversation with an optional `title`. Returns 201 |
| GET | `/conversations` | List conversations with `offset` and `limit` |
| GET | `/conversations/{conversation_id}` | Get conversation metadata |
| PATCH | `/conversations/{conversation_id}` | Rename a conversation using `title` |
| DELETE | `/conversations/{conversation_id}` | Delete the conversation, its messages and associated query history. Returns 204 |
| GET | `/conversations/{conversation_id}/messages` | List messages in conversation order with `offset` and `limit` |
| GET | `/conversations/{conversation_id}/messages/{message_id}/citations` | Read the original citation snapshots for a message |
| GET | `/settings` | Get the effective runtime settings exposed by the backend |
| PATCH | `/settings` | Update supplied runtime settings. Chunk changes take effect on upload or reindex |
| GET | `/stats` | Get document, chunk, conversation, message and query totals, query outcomes and average phase timings |
| GET | `/stats/activity` | Get daily query counts, retrieval mode counts, chat citation coverage and measured average chat latency for a UTC date window |

## Documents

Uploads accept PDF, DOCX and UTF-8 TXT. A readable PDF page is numbered from 1. TXT and DOCX return `null` for page. Chunk positions start at 0, and `start_char` and `end_char` are half-open offsets into cleaned page text or cleaned document text. The preview exposes indexed text with its configured overlap. A successful reindex produces new chunk IDs. Citation snapshots in existing messages preserve the original metadata and excerpt across reindexing and deletion.

Document states are `processing`, `ready` and `failed`. Documents with a previously published index remain searchable throughout reindexing and after a failed reindex. The `error` field records its last failure. Malformed or unreadable files return 422, oversized files return 413, and a duplicate returns 409 with `document_id`. If a new file was stored but its index failed, the error includes a `document_id` for reindexing. A Qdrant or model outage yields 503 when that service is needed.

## Retrieval and chat

Supply `query` as a string of up to 1000 characters. Optional `top_k` accepts 1–30. Pass `document_ids` to restrict results to those IDs or omit it to search the full corpus. An empty list selects no documents. Set `rerank` to override the current default for that request.

Search results include source text, filename, document and chunk IDs, page and each available ranking score. Semantic similarity, BM25 weights, RRF and reranker scores measure different aspects of relevance. Treat them as ranking signals. Timings are in milliseconds and absent phases have `null` timings.

Chat accepts the same retrieval parameters with `mode` and `conversation_id`. The default mode is `hybrid`. Omit `conversation_id` to start a conversation. The reply contains `answer`, `conversation_id`, `message_id`, `query_id`, citations, coverage and timings. Coverage is `verified` when all selected references validate, `partial` when some references are invalid and a verified excerpt remains, or `insufficient` when no excerpt can be verified. Each numbered citation includes the filename, page if known, chunk ID, chunk position and excerpt.

For `POST /chat/stream`, read the HTTP response as SSE with a streaming fetch client:

| Event | Payload |
| --- | --- |
| `status` | `{"stage":"retrieving"}` or `{"stage":"generating"}` |
| `delta` | `{"text":"..."}` for text segments after citation validation |
| `result` | The full persisted chat response, including evidence and timings |
| `error` | `status`, `code` and `detail` if an error occurs after the stream opens |

Keep-alive comments may appear while a request is running. Expect either a final result or an error event. Render filenames, excerpts and answers as text in the frontend.

## Configuration

Runtime overrides persist in PostgreSQL and take precedence over `KF_*` environment defaults. The settings API exposes chunk size and overlap, candidate and result limits, fusion parameters, threshold, reranking, Ollama model, timeouts and context limits. Service URLs, connection credentials, storage paths and CPU controls belong in the local environment. Use `KF_CORS_ORIGINS` as a JSON list of explicit frontend origins for browser development, or serve through a same-origin proxy.

## Analytics activity

`GET /stats/activity?days=14` accepts 1–90 days, including today in UTC. `daily_queries` contains a count for every date in the period. `retrieval_modes` includes every recorded search and chat by mode, including failed requests. `citation_coverage` counts completed chat outcomes. `average_response_ms` averages recorded retrieval time plus any recorded generation time on completed chats, with the measured sample count in `response_count`. The average is `null` when no completed chat has recorded timings.

## Evaluation Lab

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/evaluation/dataset` | Version, digest and counts for the packaged benchmark |
| GET | `/evaluation/runs` | Recent saved runs |
| POST | `/evaluation/runs` | Start an isolated benchmark. Returns HTTP 202 |
| GET | `/evaluation/runs/{run_id}` | Current progress or terminal status |
| POST | `/evaluation/runs/{run_id}/cancel` | Request cancellation after the current case |
| GET | `/evaluation/runs/{run_id}/report` | Saved case outcomes and aggregate results |
| GET | `/evaluation/runs/{run_id}/export?format=json` | Download JSON or CSV using the format parameter |

Run options include selected configurations, `top_k` from 1 to 30, and `generation_sample` from zero to the dataset question count. The available configurations are `semantic`, `keyword`, `hybrid`, and `hybrid_reranked`. One run can be active per application process. A partial report is available when a canceled or failed run completed at least one case.

Upload callers that need only metadata can pass `include_text=false`. They receive the same identifiers, counts and document data without the duplicated `text` and `chunks` response fields. The default keeps the original response. Indexed previews remain available through the preview endpoint.
