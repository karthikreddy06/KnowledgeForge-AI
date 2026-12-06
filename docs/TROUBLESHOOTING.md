# Troubleshooting

| Symptom | What to check |
| --- | --- |
| Docker socket denied | Check existing Docker group assignment and reopen the login shell. The local scripts can use that group directly. |
| API calls fail from the UI | Check health at the API port and through the frontend's API prefix. Check the configured Vite proxy target and selected backend port. |
| Health returns 503 | Check the service-level responses, Compose logs and `ollama list`. Verify that host Ollama listens on loopback. |
| First request is slow | Models load on demand. Keep both MiniLM weights cached and use smaller rerank candidate counts when latency matters. |
| Scanned PDF indexes no text | OCR it locally and upload the searchable version. |
| Duplicate upload returns 409 | Inspect the existing document returned by the API. Use Reindex when changing chunk settings. |
| Browser write returns 403 | Use the same-origin proxy or explicitly add the intended development origin to the CORS allowlist. |
| Chat abstains or picks a related excerpt | Inspect retrieved evidence, narrow document selection or add the missing source. A valid citation can still fail to answer the question. |
| Evaluation stopped | Check API logs and service health. A canceled run saves completed cases. Start another run after fixing service errors. |
| Documents are missing after moving hosts | Restore the matching PostgreSQL records, Qdrant collection and managed upload directory together. |
