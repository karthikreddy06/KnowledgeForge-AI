import hashlib
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import func, select, update
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema

from ..core.database import Database, lock_corpus
from ..core.services import Services
from ..models import Chunk, Document, State
from ..services.retrieval import Retrieval
from ..services.vectors import VectorStore
from .dataset import Dataset


class EvaluationWorkspace:
    """Use ordinary retrieval against a versioned, benchmark-only schema and collection."""

    def __init__(self, services: Services, dataset: Dataset):
        settings = services.settings
        digest = hashlib.sha256(
            f"{dataset.digest}:{settings.qdrant_collection}:{settings.embedding_model}".encode()
        ).hexdigest()
        self.namespace = f"kf_eval_{digest[:24]}"
        self.source_db = services.db
        self.dataset = dataset
        self.models = services.models
        url = make_url(settings.database_url).update_query_dict({"options": f"-csearch_path={self.namespace}"})
        self.db = Database(
            url.render_as_string(hide_password=False), settings.service_timeout, corpus_namespace=self.namespace,
        )
        self.vectors = VectorStore(settings.model_copy(update={"qdrant_collection": self.namespace}))
        self.retrieval = Retrieval(self.db, self.models, self.vectors)
        self.passages = {
            self._id(passage.id): (passage.id, document.title, passage.text)
            for document in dataset.documents for passage in document.passages
        }
        self._initialize()

    def _id(self, key):
        return uuid5(NAMESPACE_URL, f"{self.namespace}/{key}")

    def _initialize(self):
        try:
            with self.source_db.engine.begin() as connection:
                connection.execute(CreateSchema(self.namespace, if_not_exists=True))
            self.db.initialize()
            self.vectors.ping()
            with self.db.sessions.begin() as session:
                lock_corpus(session, namespace=self.namespace)
                indexed = session.scalar(select(func.count()).select_from(Chunk))
                points = self.vectors.client.count(self.vectors.collection, exact=True).count
                if indexed == len(self.passages) and points == indexed:
                    return
                for item in self.dataset.documents:
                    document_id, generation = self._id(f"document/{item.id}"), self._id(f"generation/{item.id}")
                    body = "\n".join(passage.text for passage in item.passages)
                    if session.get(Document, document_id) is None:
                        session.add(Document(
                            id=document_id, filename=item.title, file_type=".txt",
                            file_hash=hashlib.sha256(f"{item.id}:{body}".encode()).hexdigest(),
                            size_bytes=len(body.encode()), status="ready", active_generation=generation,
                            chunk_count=len(item.passages), character_count=len(body),
                        ))
                        session.flush()
                    chunks = []
                    offset = 0
                    for position, passage in enumerate(item.passages):
                        chunk = Chunk(id=self._id(passage.id), document_id=document_id, position=position,
                                      start_char=offset, end_char=offset + len(passage.text), text=passage.text)
                        chunks.append(chunk)
                        session.merge(chunk)
                        offset += len(passage.text) + 1
                    self.vectors.upsert(generation, chunks, self.models.embed([chunk.text for chunk in chunks]))
                session.execute(update(State).where(State.id == 1).values(corpus_revision=State.corpus_revision + 1))
        except BaseException:
            self.close()
            raise

    def close(self):
        self.vectors.close()
        self.db.close()
