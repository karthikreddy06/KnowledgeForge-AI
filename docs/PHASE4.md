# Phase 4 verification

## Published GitHub baseline

At the start, local `main`, `origin/main` and the live remote agreed at `63b2f880ca0448c8b1f1781280e639083091aeea`. Both published CI jobs passed. Chrome decoded all seven published README screenshots, rendered six Mermaid SVG diagrams on the architecture and deployment pages, and the review resolved 40 local references. A pattern scan of the 132 distinct blobs across the three published commits found no confirmed secrets or private uploads. The largest blob was the 661,031-byte benchmark JSON. The final Phase 4 commit was subsequently published and its backend and frontend CI jobs passed. [Final Phase 4 CI](https://github.com/karthikreddy06/KnowledgeForge-AI/actions/runs/47671975800) · [Baseline CI](https://github.com/karthikreddy06/KnowledgeForge-AI/actions/runs/47670684520)

## Evidence sufficiency

The preceding implementation validated that a selected ID pointed to an authentic excerpt, but noun overlap let the selector promote a neighboring fact. In the frozen run, a question asked for a fee and received a schedule. The fix checks recognizable requested facts such as prices, physical quantities and contact identifiers before sending candidates to the selector. It checks coverage again on the selected excerpts. If a required value is missing, the answer abstains and carries no supporting citations. Structurally valid reference IDs remain distinct from evidence sufficiency in the metrics.

The before/after runs use the same dataset digest, K=5, four configurations and the same 16 question IDs per method for answer generation. All 192 ranked passage lists matched exactly. On every method, the sampled answerable outputs matched the original run and mean labeled evidence coverage stayed 0.571429.

| Frozen run configuration | Recall@5 before → after | nDCG@5 before → after | Correct abstentions before → after |
| --- | ---: | ---: | ---: |
| Semantic | 0.956 → 0.956 | 0.912 → 0.912 | 1/2 → 2/2 |
| BM25 | 0.952 → 0.952 | 0.930 → 0.930 | 1/2 → 2/2 |
| Hybrid | 0.976 → 0.976 | 0.916 → 0.916 | 1/2 → 2/2 |
| Hybrid with reranking | 1.000 → 1.000 | 0.987 → 0.987 | 1/2 → 2/2 |

Reference validity remained 1.000. The gate avoided one Ollama call per method on the frozen sample. The follow-up run took 139.34 seconds versus 94.25 seconds originally, and recorded higher phase latencies during concurrent local verification. These are uncontrolled timings and do not establish a latency improvement. [Frozen JSON](../evaluation/results/meridian-k5.json) · [Phase 4 JSON](../evaluation/results/phase4-meridian-k5.json) · [Phase 4 CSV](../evaluation/results/phase4-meridian-k5.csv)

The independently labeled holdout adds 11 unanswerable queries and four answerable controls without modifying the original benchmark. Hybrid reranking abstained on **4/11 before and 9/11 after**. It cited labeled evidence for the same single positive control in both runs. A preservative question and an exact approval-identity question still received insufficient excerpts. Typed checks are conservative and limited in scope. Exact references do not establish open-domain entailment. [Holdout questions](../evaluation/dataset/holdout.json) · [Before](../evaluation/results/phase4-holdout-before.json) · [After](../evaluation/results/phase4-holdout-after.json)

To reproduce:

```bash
backend/.venv/bin/python scripts/benchmark.py \
  --top-k 5 --generation-sample 16 --output evaluation/results/phase4-local
HF_HUB_OFFLINE=1 backend/.venv/bin/python -m scripts.evaluate_holdout \
  --output evaluation/results/phase4-local-holdout.json
```

## Browser and delivery verification

Chrome checked all eight routes at 390px and 1440px in light and dark themes, for 32 combinations. The final matrix found no document overflow, unnamed interactive controls or application console errors. The review also exercised health loading and degraded states, citation source navigation, and real evaluation charts at 320px. Fixes covered keyboard focus when opening the page switcher and confirmation dialogs, accessible labels on retrieval fields, and overlapping labels in both evaluation charts.

The post-change backend live suite passed 34 tests. An initial concurrent run exceeded the older 24-second test polling window while the full benchmark was running. The test helper now uses a bounded 60-second deadline with cancellation on overrun. The final rerun completed in 20.07 seconds, with the expected Qdrant warning from the intentional outage test. Python lint, TypeScript, ESLint, 13 frontend tests and the production build passed. All five Chrome end-to-end tests passed in 31.6 seconds. The updated cached Compose images started and the container smoke test confirmed the evidence gate rejected a schedule as a price while accepting explicit currency evidence.

See [Backup](BACKUP.md) for the restore drill and [Storage](STORAGE.md) for the read-only measurements. The verified backup is still local to this machine. Keep it and verify an independent copy before any approved cleanup.
