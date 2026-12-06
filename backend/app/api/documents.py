from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Query, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy import select

from ..core.config import MAX_UPLOAD_BYTES
from ..core.database import lock_corpus
from ..models import Chunk, Document
from ..schemas import ChunkInfo, DocumentInfo, UploadResult
from ..services.ingestion import get_document
from .dependencies import Backend

router = APIRouter(prefix="/documents", tags=["Documents"])


class Preview(BaseModel):
    document: DocumentInfo
    chunks: list[ChunkInfo]
    offset: int
    next_offset: int | None


@router.post("/upload", response_model=UploadResult, response_model_exclude_unset=True)
def upload_document(
    file: Annotated[UploadFile, File(description="PDF, DOCX or UTF-8 TXT, up to 10 MB")], backend: Backend,
    include_text: bool = Query(True, description="Include extracted text and chunks in the upload response"),
):
    """Parse and index a document synchronously. Duplicate content returns HTTP 409."""
    return backend.ingestion.upload(
        file.filename or "", file.file.read(MAX_UPLOAD_BYTES + 1), backend.runtime(), include_text=include_text,
    )


@router.get("", response_model=list[DocumentInfo])
def list_documents(backend: Backend, offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=200)):
    """List document metadata, including processing status."""
    with backend.db.sessions() as session:
        return list(session.scalars(
            select(Document).order_by(Document.created_at.desc(), Document.id).offset(offset).limit(limit)
        ))


@router.get("/{document_id}", response_model=DocumentInfo)
def document_details(document_id: UUID, backend: Backend):
    """Get metadata and the latest processing status for a document."""
    with backend.db.sessions() as session:
        return get_document(session, document_id)


@router.get("/{document_id}/preview", response_model=Preview)
def preview_document(
    document_id: UUID, backend: Backend, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100),
):
    """Read extracted passages in document order with page-relative offsets."""
    with backend.db.sessions.begin() as session:
        lock_corpus(session, shared=True)
        document = get_document(session, document_id)
        chunks = list(session.scalars(select(Chunk).where(Chunk.document_id == document_id)
            .order_by(Chunk.position).offset(offset).limit(limit + 1)))
        return Preview(
            document=DocumentInfo.model_validate(document), chunks=[ChunkInfo.model_validate(chunk) for chunk in chunks[:limit]],
            offset=offset, next_offset=offset + limit if len(chunks) > limit else None,
        )


@router.delete("/{document_id}", status_code=204)
def delete_document(document_id: UUID, backend: Backend):
    """Remove a managed document, its chunks and its search entries."""
    backend.ingestion.delete(document_id)
    return Response(status_code=204)


@router.post("/{document_id}/reindex", response_model=DocumentInfo)
def reindex_document(document_id: UUID, backend: Backend):
    """Rebuild chunks and vectors from the original file using current chunk settings."""
    return backend.ingestion.reindex(document_id, backend.runtime())
