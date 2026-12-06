# KnowledgeForge AI frontend

## Start the local workspace

Use Node.js 22.12 or later and npm 10 or later. The workspace was verified with Node.js 24.23.0 and npm 11.21.3.

In a terminal at the repository root, start the Part 1 services and backend if they are down.

```bash
sg docker -c 'docker compose up -d --wait postgres qdrant'
ollama list
backend/.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In another terminal at the repository root, install and run the frontend.

```bash
npm --prefix frontend ci
npm --prefix frontend run dev
```

| Resource | Local address |
| --- | --- |
| Workspace | [http://127.0.0.1:5173](http://127.0.0.1:5173) |
| FastAPI | [http://127.0.0.1:8000](http://127.0.0.1:8000) |
| Swagger | [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) |
| Production-build preview | [http://127.0.0.1:4173](http://127.0.0.1:4173) |

The browser calls the same-origin `/api` prefix in development and build preview. Configure `API_PROXY_TARGET` in `frontend/.env.local` to use a different backend target. If deliberately connecting to a separate origin, set `VITE_API_BASE_URL` before building and allow that frontend origin in `KF_CORS_ORIGINS`. See the local [environment example](../frontend/.env.example) and [Vite proxy options](https://vite.dev/config/preview-options.html#preview-proxy).

## Verify

```bash
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend run preview
```

With the backend and its services running, use `npm --prefix frontend run test:e2e` for the Playwright suite with Google Chrome. The tests upload uniquely named fictional documents and delete those documents during teardown. The settings test restores the selected model and numeric settings it changed. Browser tests make real retrieval calls and those calls appear in Analytics. The backend regression suite runs with `HF_HUB_OFFLINE=1 backend/.venv/bin/python -m pytest --live -q` when the model weights are already cached.

To explore the app manually, upload the files under [the Alderspan sample corpus](../samples/alderspan/), compare retrieval modes in Search Playground, and ask for the Alder Relay emergency access code. Open a numbered citation to see the recorded excerpt and, where the original chunk still exists, its current source context.

## Integration handover

- React Router loads each workspace route on demand. TanStack Query caches API reads and refreshes document, conversation and statistics queries after mutations. The shared API client handles errors, request cancellation, upload progress and SSE.
- New chats are persisted when the first answer completes. An open chat can be canceled using the stop control. The UI displays the backend's retrieval and generation events and shows verified text when the stream returns it. A failed stream exposes a retry action.
- Live metrics come from `GET /stats` and `GET /stats/activity`. Activity windows use UTC days. Chat response latency is the sum of measured retrieval and generation phases for completed chats. Counts include recorded test and interactive activity.
- System Health reports only checks exposed by FastAPI. It shows the configured Ollama model and identifies embedding and reranking as on-demand models without independent readiness signals. Scanned PDFs still require OCR before upload.
- Part 3 can add the Evaluation Lab as a separate lazy route. Its formal benchmark data and metrics should be presented alongside, and separately from, the live activity and latency already available in Analytics.

## Evaluation Lab

The eighth route, `/evaluation`, compares four retrieval methods against the frozen Meridian fixture. Select methods, Top-K and the generation sample before launching a run. The UI polls only the active status, supports cancellation, and displays report-level and per-question results. JSON and CSV download directly from the saved report endpoints. The Compose frontend serves the same application bundle through a same-origin Nginx proxy. See [evaluation methodology](EVALUATION.md) and [local deployment](DEPLOYMENT.md).
