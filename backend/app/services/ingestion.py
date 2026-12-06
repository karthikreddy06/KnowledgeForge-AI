import logging
from hashlib import sha256
from itertools import islice
from pathlib import Path
from uuid import UUID, uuid4

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from ..core.config import MAX_UPLOAD_BYTES, RuntimeSettings, Settings
from ..core.database import Database, lock_corpus, lock_document
from ..core.errors import AppError, ServiceUnavailable
from ..models import Chunk, Document, IndexGeneration, RemovedFile, State
from .document_parser import ALLOWED_TYPES, Page, clean_text, extract_pages
from .ml import LocalModels
from .text_chunker import chunk_spans
from .vectors import VectorStore

logger = logging.getLogger(__name__)


class Ingestion:
    def __init__(self, settings: Settings, db: Database, models: LocalModels, vectors: VectorStore):
        self.settings = settings
        self.db = db
        self.models = models
        self.vectors = vectors

    def _path(self, document_id: UUID, file_type: str) -> Path:
        if file_type not in ALLOWED_TYPES:
            raise ValueError("Invalid stored file type")
        return self.settings.upload_dir / f"{document_id}{file_type}"

    def _parse(self, path: Path) -> list[Page]:
        try:
            return extract_pages(path, self.settings.max_extracted_chars)
        except Exception as exc:
            logger.info("Document extraction failed for %s (%s)", path.name, type(exc).__name__)
            raise AppError(422, "extraction_failed", "Unable to extract document text") from exc

    def _index(
        self, session: Session, document: Document, pages: list[Page],
        generation: UUID, runtime: RuntimeSettings,
    ) -> list[Chunk]:
        chunks = []
        for page in pages:
            for span in chunk_spans(page.text, runtime.chunk_size, runtime.chunk_overlap):
                if len(chunks) >= self.settings.max_chunks:
                    raise AppError(422, "too_many_chunks", "Document exceeds the chunk limit")
                chunks.append(Chunk(
                    id=uuid4(), document_id=document.id, position=len(chunks),
                    page=page.number, text=span.text, start_char=span.start, end_char=span.end,
                ))

        # Register staging durably before Qdrant receives any points. Upload/reindex holds
        # the document lock until publication or rollback, so cleanup cannot race staging.
        with self.db.aux_sessions.begin() as staging:
            staging.add(IndexGeneration(id=generation, document_id=document.id))

        iterator = iter(chunks)
        while batch := list(islice(iterator, self.settings.embedding_batch_size)):
            vectors = self.models.embed([chunk.text for chunk in batch])
            self.vectors.upsert(generation, batch, vectors)

        lock_corpus(session)
        session.execute(delete(Chunk).where(Chunk.document_id == document.id))
        session.add_all(chunks)
        document.character_count = sum(len(page.text) for page in pages) + len(pages) - 1
        document.chunk_count = len(chunks)
        document.page_count = len(pages) if pages[0].number is not None else None
        document.active_generation = generation
        document.status = "ready"
        document.error = None
        session.execute(update(State).where(State.id == 1).values(corpus_revision=State.corpus_revision + 1))
        return chunks

    def upload(self, raw_name: str, content: bytes, runtime: RuntimeSettings, *, include_text: bool = True) -> dict:
        try:
            filename = clean_text(raw_name.replace("\\", "/").rsplit("/", 1)[-1])
        except ValueError as exc:
            raise AppError(400, "invalid_filename", "Invalid filename") from exc
        file_type = Path(filename).suffix.lower()
        if len(filename) > 255 or "\n" in filename:
            raise AppError(400, "invalid_filename", "Invalid filename")
        if file_type not in ALLOWED_TYPES:
            raise AppError(400, "unsupported_format", "Unsupported file format")
        if len(content) > MAX_UPLOAD_BYTES:
            raise AppError(413, "file_too_large", "File exceeds 10 MB limit")
        if not content:
            raise AppError(400, "empty_file", "Empty file")
        if file_type == ".pdf" and b"%PDF-" not in content[:1024]:
            raise AppError(422, "extraction_failed", "Unable to extract document text")
        if file_type == ".docx" and not content.startswith(b"PK\x03\x04"):
            raise AppError(422, "extraction_failed", "Unable to extract document text")

        document_id, generation = uuid4(), uuid4()
        file_hash = sha256(content).hexdigest()
        path = self._path(document_id, file_type)
        registered = False
        try:
            with self.db.sessions.begin() as session:
                lock_document(session, document_id)
                with self.db.aux_sessions.begin() as registration:
                    while True:
                        created = registration.scalar(insert(Document).values(
                            id=document_id, filename=filename, file_type=file_type, file_hash=file_hash,
                            size_bytes=len(content), status="processing", character_count=0, chunk_count=0,
                        ).on_conflict_do_nothing(index_elements=[Document.file_hash]).returning(Document.id))
                        if created is not None:
                            break
                        existing = registration.scalar(select(Document.id).where(Document.file_hash == file_hash))
                        if existing is not None:
                            raise AppError(409, "duplicate_document", "Document already uploaded", document_id=str(existing))

                    try:
                        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                        with path.open("xb") as file:
                            file.write(content)
                        pages = self._parse(path)
                    except (AppError, OSError) as exc:
                        if not isinstance(exc, FileExistsError):
                            path.unlink(missing_ok=True)
                        if isinstance(exc, AppError):
                            raise
                        raise ServiceUnavailable("Upload storage") from exc
                registered = True
                document = session.get(Document, document_id)
                chunks = self._index(session, document, pages, generation, runtime)
            self.cleanup(document_id)
            response = {
                "document": document, "document_id": document.id, "filename": document.filename,
                "file_type": document.file_type, "character_count": document.character_count,
                "chunk_count": document.chunk_count,
            }
            if include_text:
                response.update(text="\n".join(page.text for page in pages), chunks=[chunk.text for chunk in chunks])
            return response
        except AppError as exc:
            if registered:
                self._record_index_failure(document_id, exc)
            raise

    def reindex(self, document_id: UUID, runtime: RuntimeSettings) -> Document:
        generation = uuid4()
        try:
            with self.db.sessions.begin() as session:
                lock_document(session, document_id)
                with self.db.aux_sessions.begin() as status:
                    document = get_document(status, document_id)
                    document.status = "processing"
                    document.error = None
                    status.flush()
                document = get_document(session, document_id)
                pages = self._parse(self._path(document.id, document.file_type))
                self._index(session, document, pages, generation, runtime)
        except AppError as exc:
            if exc.status != 404:
                self._record_index_failure(document_id, exc)
            raise
        self.cleanup(document_id)
        return document

    def _record_index_failure(self, document_id: UUID, error: AppError) -> None:
        # A newer retry may have completed between the rollback and this recovery.
        with self.db.sessions.begin() as session:
            lock_document(session, document_id)
            document = session.get(Document, document_id)
            if document is not None and document.status == "processing":
                document.status = "ready" if document.active_generation else "failed"
                document.error = str(error)
        error.body["document_id"] = str(document_id)
        self.cleanup(document_id)

    def delete(self, document_id: UUID) -> None:
        with self.db.sessions.begin() as session:
            lock_document(session, document_id)
            document = get_document(session, document_id)
            lock_corpus(session)
            session.add(RemovedFile(document_id=document.id, file_type=document.file_type))
            session.delete(document)
            session.execute(update(State).where(State.id == 1).values(corpus_revision=State.corpus_revision + 1))
        self.cleanup(document_id)

    def cleanup(self, document_id: UUID, *, recover: bool = False) -> None:
        try:
            with self.db.sessions.begin() as session:
                if not lock_document(session, document_id, wait=False):
                    return
                document = session.get(Document, document_id)
                active = document.active_generation if document else None
                if recover and document and document.status == "processing":
                    document.status = "ready" if active else "failed"
                    document.error = "Indexing was interrupted. Retry reindexing."
                file_entry = session.get(RemovedFile, document_id)
                if file_entry:
                    self._path(document_id, file_entry.file_type).unlink(missing_ok=True)
                    session.delete(file_entry)
                generations = list(session.scalars(select(IndexGeneration).where(
                    IndexGeneration.document_id == document_id
                )))
                for generation in generations:
                    if generation.id != active:
                        self.vectors.delete_generation(generation.id)
                        session.delete(generation)
        except Exception:
            logger.warning("Deferred cleanup for document %s", document_id, exc_info=True)

    def recover(self) -> None:
        with self.db.sessions() as session:
            pending = select(Document.id).where(Document.status == "processing")
            retired = select(IndexGeneration.document_id).outerjoin(
                Document, Document.active_generation == IndexGeneration.id
            ).where(Document.id.is_(None))
            ids = list(session.scalars(pending.union(retired, select(RemovedFile.document_id))))
        for document_id in ids:
            self.cleanup(document_id, recover=True)


def get_document(session: Session, document_id: UUID) -> Document:
    document = session.get(Document, document_id)
    if document is None:
        raise AppError(404, "document_not_found", "Document not found")
    return document
