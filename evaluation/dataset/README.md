# Meridian Observatory Network benchmark

Version 1.0 contains 12 fictional documents, each with four passages. The 48 questions include 42 answerable questions and six intentional near misses. Each passage has a stable ID independent of vector IDs or database IDs.

| Category | Questions | Focus |
| --- | ---: | --- |
| Exact keyword | 7 | Tags, form IDs, and part numbers |
| Semantic paraphrase | 7 | Restated intent and descriptive terminology |
| Technical | 6 | Operational terms, units, and measurement logic |
| Numerical | 6 | Exact values, shared units, and simple arithmetic |
| Distractor | 5 | Overlapping names, values, identifiers, or schedules |
| Ambiguous | 5 | Multiple documented interpretations |
| Multi-evidence | 6 | Facts from two passages, often across documents |
| Unanswerable | 6 | Plausible questions with a missing fact or qualification |

The passages and the question labels were authored and checked before retrieval. Each relevance map contains the evidence that a question requires or directly benefits from. An omitted passage has grade 0. Grade 3 supplies a direct answer or a required part of a multi-passage answer. Grade 2 disambiguates a direct answer. Grade 1 supplies supporting context. Unanswerable questions have an empty relevance map and a null expected answer.

Expected answers are examples of the intended interpretation. Some combine multiple facts or compute a simple difference. A system may retrieve all the necessary evidence even when its extractive answer does not reproduce that interpretation. Evaluate citation references, gold evidence coverage, and the factual adequacy of the answer as distinct properties.
