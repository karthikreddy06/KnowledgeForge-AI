import logging
from threading import Lock
from uuid import UUID

from qdrant_client import QdrantClient, models
from qdrant_client.http.exceptions import UnexpectedResponse

from ..core.config import Settings
from ..core.errors import ServiceUnavailable
from ..models import Chunk
from .ml import DIMENSIONS

logger = logging.getLogger(__name__)


class VectorStore:
    def __init__(self, settings: Settings):
        self.collection = settings.qdrant_collection
        self.client = QdrantClient(url=settings.qdrant_url, timeout=settings.service_timeout)
        self._lock = Lock()
        self._initialized = False

    def _ensure_collection(self) -> None:
        with self._lock:
            if self._initialized:
                return
            if not self.client.collection_exists(self.collection):
                try:
                    self.client.create_collection(
                        self.collection, vectors_config=models.VectorParams(size=DIMENSIONS, distance=models.Distance.COSINE),
                    )
                except UnexpectedResponse as exc:
                    if exc.status_code != 409 or not self.client.collection_exists(self.collection):
                        raise
            config = self.client.get_collection(self.collection).config.params.vectors
            if not isinstance(config, models.VectorParams) or config.size != DIMENSIONS or config.distance != models.Distance.COSINE:
                raise ValueError("Qdrant collection must use 384-dimensional cosine vectors")
            self.client.create_payload_index(
                self.collection, "generation", models.PayloadSchemaType.KEYWORD, wait=True
            )
            self._initialized = True

    def ping(self) -> None:
        self._ensure_collection()
        self.client.get_collection(self.collection)

    def upsert(self, generation: UUID, chunks: list[Chunk], vectors: list[list[float]]) -> None:
        try:
            self._ensure_collection()
            points = [
                models.PointStruct(
                    id=str(chunk.id), vector=vector,
                    payload={"generation": str(generation), "document_id": str(chunk.document_id), "page": chunk.page},
                )
                for chunk, vector in zip(chunks, vectors, strict=True)
            ]
            self.client.upsert(self.collection, points, wait=True)
        except Exception as exc:
            logger.exception("Vector upsert failed")
            raise ServiceUnavailable("Qdrant") from exc

    def search(self, vector: list[float], generations: list[UUID], limit: int, threshold: float) -> list[tuple[UUID, float]]:
        try:
            self._ensure_collection()
            response = self.client.query_points(
                self.collection, query=vector, limit=limit, score_threshold=threshold,
                query_filter=models.Filter(must=[models.FieldCondition(
                    key="generation", match=models.MatchAny(any=[str(item) for item in generations])
                )]),
                with_payload=False,
            )
            return [(UUID(str(point.id)), point.score) for point in response.points]
        except Exception as exc:
            logger.exception("Vector retrieval failed")
            raise ServiceUnavailable("Qdrant") from exc

    def delete_generation(self, generation: UUID) -> None:
        self._ensure_collection()
        self.client.delete(
            self.collection, wait=True, points_selector=models.FilterSelector(filter=models.Filter(must=[
                models.FieldCondition(key="generation", match=models.MatchValue(value=str(generation)))
            ])),
        )

    def close(self) -> None:
        self.client.close()
