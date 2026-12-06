import logging
from threading import Lock

import numpy as np

from ..core.config import Settings
from ..core.errors import ServiceUnavailable

logger = logging.getLogger(__name__)
DIMENSIONS = 384


class LocalModels:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._encoder = None
        self._reranker = None
        # Serialize the CPU-heavy operations and first loads across requests.
        self._lock = Lock()

    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        try:
            with self._lock:
                if self._encoder is None:
                    import torch
                    from sentence_transformers import SentenceTransformer

                    torch.set_num_threads(self.settings.torch_threads)
                    self._encoder = SentenceTransformer(
                        self.settings.embedding_model, device="cpu", trust_remote_code=False
                    )
                vectors = self._encoder.encode(
                    texts, batch_size=self.settings.embedding_batch_size,
                    normalize_embeddings=True, show_progress_bar=False,
                )
            if vectors.shape != (len(texts), DIMENSIONS) or not np.isfinite(vectors).all():
                raise ValueError("Unexpected embedding dimensions or non-finite values")
            return vectors.tolist()
        except Exception as exc:
            logger.exception("Embedding failed")
            raise ServiceUnavailable("Embedding model") from exc

    def rerank(self, query: str, passages: list[str]) -> list[float]:
        if not passages:
            return []
        try:
            with self._lock:
                if self._reranker is None:
                    import torch
                    from sentence_transformers import CrossEncoder

                    torch.set_num_threads(self.settings.torch_threads)
                    self._reranker = CrossEncoder(
                        self.settings.reranker_model, device="cpu", max_length=256, trust_remote_code=False
                    )
                scores = self._reranker.predict(
                    [(query, passage) for passage in passages],
                    batch_size=self.settings.rerank_batch_size, show_progress_bar=False,
                )
            if scores.shape != (len(passages),) or not np.isfinite(scores).all():
                raise ValueError("Invalid reranker scores")
            return scores.tolist()
        except Exception as exc:
            logger.exception("Reranking failed")
            raise ServiceUnavailable("Reranking model") from exc
