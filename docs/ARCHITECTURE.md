# Architecture

React uses a local same-origin proxy to call FastAPI. PostgreSQL holds structured records, Qdrant holds vectors, and the backend uses CPU MiniLM models and host-based Ollama. The Evaluation Lab exercises the same retriever and evidence selector with an isolated corpus.

```mermaid
flowchart LR
    U[Local browser] --> F[React via Vite or Nginx]
    F --> A[FastAPI]
    A --> P[(PostgreSQL)]
    A --> Q[(Qdrant)]
    A --> M[CPU MiniLM models]
    A --> O[Host Ollama]
    A --> FS[Managed files and benchmark reports]
    A --> E[Evaluation runner]
    E --> ED[(Isolated PostgreSQL schema)]
    E --> EQ[(Isolated Qdrant collection)]
```

## Ingestion

```mermaid
flowchart LR
    F[Upload] --> V[Validate type and size]
    V --> H[Hash and reserve UUID]
    H --> P[Parse and clean]
    P --> C[Chunk with overlap and page metadata]
    C --> E[Batch embed on CPU]
    E --> Q[Stage vectors]
    Q --> S[Publish SQL chunks and active generation]
    S --> R[Rebuild BM25 on next keyword query]
```

Each reindex keeps the prior generation searchable until publication. The active-generation filter hides staged and removed vectors. Durable markers allow obsolete generation and file cleanup to be retried.

## Retrieval and answer generation

```mermaid
flowchart LR
    Q[Query and document scope] --> V[Cosine similarity]
    Q --> B[BM25 token matching]
    V --> H[Weighted RRF for hybrid mode]
    B --> H
    V --> C[Candidate ranking]
    B --> C
    H --> C
    C --> R{Reranking enabled}
    R -->|Yes| X[Cross-encoder over bounded prefix]
    R -->|No| T[Top-K]
    X --> T
```

```mermaid
sequenceDiagram
    participant UI as Browser
    participant API as FastAPI
    participant R as Retrieval
    participant L as Host Ollama
    participant DB as PostgreSQL
    UI->>API: POST /chat/stream
    API-->>UI: retrieving status
    API->>R: Query and document scope
    R-->>API: Ranked source passages
    opt Eligible excerpts exist
        API-->>UI: generating status
        API->>L: Select IDs from constrained catalog
        L-->>API: Structured evidence IDs
        API->>API: Validate IDs and exact excerpts
    end
    API->>DB: Persist messages, citation snapshots and metrics
    API-->>UI: Verified text segments and saved result
```

## Data model

```mermaid
erDiagram
    DOCUMENT ||--o{ CHUNK : contains
    DOCUMENT |o..o{ INDEX_GENERATION : tracked-by-id
    CONVERSATION ||--o{ MESSAGE : contains
    CONVERSATION |o--o{ QUERY_HISTORY : associated
    MESSAGE {
        uuid conversation_id
        json citations
        json coverage
    }
    DOCUMENT {
        uuid id
        string file_hash
        uuid active_generation
    }
    CHUNK {
        uuid document_id
        int position
        int page
        text text
    }
    QUERY_HISTORY {
        string mode
        string outcome
        float retrieval_ms
    }
```

The singleton settings row stores runtime overrides and the corpus revision. Index generations and removed-file rows survive logical deletion long enough to retry cleanup. The schema revision table records SQL migrations. Evaluation history and exports use atomic local files and stable fixture passage IDs.
