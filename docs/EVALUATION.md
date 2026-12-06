# Evaluation guide

The [Meridian Observatory Network fixture](../evaluation/dataset/README.md) contains 12 fictional documents, 48 passages and 48 questions. Its 42 answerable and 6 unanswerable questions cover keywords, paraphrases, technical language, numbers, distractors, ambiguity and multi-passage evidence. The qrels were authored before retrieval. The SHA-256 fixture digest is recorded on each run.

```bash
backend/.venv/bin/python scripts/benchmark.py \
  --top-k 5 --generation-sample 16 --output evaluation/results/meridian-recheck
```

The CLI and Evaluation Lab use the same API. Select configurations with `--configuration` and use `--generation-sample 0` for retrieval-only runs. Generation uses the same deterministic balanced sample for every selected method. All 48 questions are retrieved. Each evidence passage becomes one fixed fixture chunk so that methods use identical boundaries.

| Metric | Calculation |
| --- | --- |
| Precision@K | Distinct relevant hits divided by K, including unfilled ranks |
| Recall@K | Distinct relevant hits divided by all labeled relevant passages |
| Hit Rate@K | Fraction of answerable questions with any relevant hit within K |
| MRR@K | Mean reciprocal rank of the first relevant hit, zero on a miss |
| nDCG@K | DCG over ideal DCG, using gain `2^grade - 1` and discount `log2(rank + 1)` |
| Reference validity | Valid reference submissions divided by valid and invalid submissions |
| Evidence coverage | Mean fraction of labeled relevant passages cited for sampled answerable questions |
| Unanswerable abstention | Fraction of sampled unanswerable questions explicitly abstained on |
| Response latency | Wall time for retrieval, generation when called, and validation on sampled cases |

Ranking metrics are macro-averaged over answerable questions. Any positive grade counts as relevant for binary measures. Provider failures are counted separately from abstentions. Reference validity checks structural resolution to eligible excerpts. Evidence coverage uses independent labels and does not assess the factual entailment of every clause, calculation or inference.

## Measured comparison

| Method | P@5 | R@5 | Hit@5 | MRR@5 | nDCG@5 | Retrieval mean | Rerank mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Semantic vector | 0.271 | 0.956 | 0.976 | 0.917 | 0.912 | 47.72 ms | — |
| BM25 keyword | 0.267 | 0.952 | 0.976 | 0.946 | 0.930 | 3.90 ms | — |
| Hybrid RRF | 0.276 | 0.976 | 0.976 | 0.912 | 0.916 | 22.49 ms | — |
| Hybrid + reranker | 0.286 | 1.000 | 1.000 | 0.988 | 0.987 | 150.75 ms | 129.61 ms |

Run `12063045-05b4-4f9a-a682-8790cc5bd064` completed 192 cases in 94.25 seconds, including 11.40 seconds of setup and warm-up. Each method evaluated 16 generation cases with 11 Ollama calls, 11 valid references, zero invalid references and mean evidence coverage of 0.571 across 14 answerable generation cases. One of two sampled unanswerable cases abstained for each method. The other returned a structurally valid but insufficient excerpt.

Average sampled response times in table order were 1672.44, 1100.67, 956.18 and 962.40 ms. Execution order, service warm-up and concurrent laptop load limit timing comparisons. This small fictional set measures behavior on its labels. Broader quality claims require independent corpora.

The [JSON report](../evaluation/results/meridian-k5.json) includes full configuration, rankings, citations, excerpts and phase timings. The [CSV](../evaluation/results/meridian-k5.csv) contains one row per evaluated configuration and question.
