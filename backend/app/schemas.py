from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

Mode = Literal["semantic", "keyword", "hybrid"]
QUERY_LIMIT = 1000


class FromRow(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class DocumentInfo(FromRow):
    id: UUID
    filename: str
    file_type: str
    file_hash: str
    size_bytes: int
    status: Literal["processing", "ready", "failed"]
    error: str | None
    page_count: int | None
    character_count: int
    chunk_count: int
    created_at: datetime
    updated_at: datetime


class UploadResult(BaseModel):
    document: DocumentInfo
    document_id: UUID
    filename: str
    file_type: str
    character_count: int
    text: str | None = None
    chunk_count: int
    chunks: list[str] | None = None


class ChunkInfo(FromRow):
    id: UUID
    document_id: UUID
    position: int
    page: int | None
    start_char: int
    end_char: int
    text: str


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=QUERY_LIMIT)
    top_k: int | None = Field(None, ge=1, le=30)
    document_ids: list[UUID] | None = Field(None, max_length=100)
    rerank: bool | None = None

    @field_validator("query")
    @classmethod
    def clean_query(cls, value: str) -> str:
        value = value.strip()
        if not value or "\x00" in value:
            raise ValueError("Enter a non-empty text query")
        return value


class SearchHit(BaseModel):
    chunk: ChunkInfo
    filename: str
    semantic_score: float | None = None
    keyword_score: float | None = None
    rrf_score: float | None = None
    rerank_score: float | None = None


class Timings(BaseModel):
    semantic_ms: float | None = None
    keyword_ms: float | None = None
    fusion_ms: float | None = None
    rerank_ms: float | None = None
    retrieval_ms: float | None = None
    generation_ms: float | None = None


class SearchResult(BaseModel):
    query_id: UUID | None = None
    mode: Mode
    results: list[SearchHit]
    timings: Timings


class ChatRequest(SearchRequest):
    conversation_id: UUID | None = None
    mode: Mode = "hybrid"


class Citation(BaseModel):
    number: int
    document_id: UUID
    filename: str
    page: int | None
    chunk_id: UUID
    chunk_position: int
    excerpt: str


class EvidenceCoverage(BaseModel):
    status: Literal["verified", "partial", "insufficient"]
    cited_passages: int = 0
    checked_references: int = 0
    invalid_references: list[str] = Field(default_factory=list)


class ChatResult(BaseModel):
    conversation_id: UUID
    message_id: UUID
    query_id: UUID
    answer: str
    citations: list[Citation]
    coverage: EvidenceCoverage
    timings: Timings


class ConversationInput(BaseModel):
    title: str = Field(default="New conversation", min_length=1, max_length=160)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        value = value.strip()
        if not value or "\x00" in value:
            raise ValueError("Enter a non-empty title")
        return value


class ConversationInfo(FromRow):
    id: UUID
    title: str
    created_at: datetime
    updated_at: datetime


class MessageInfo(FromRow):
    id: UUID
    conversation_id: UUID
    position: int
    role: Literal["user", "assistant"]
    content: str
    citations: list[Citation]
    coverage: EvidenceCoverage | None
    created_at: datetime


class Statistics(BaseModel):
    documents: dict[str, int]
    chunks: int
    conversations: int
    messages: int
    queries: int
    query_outcomes: dict[str, int]
    average_timings_ms: Timings


class DailyQueryCount(BaseModel):
    date: date
    count: int


class QueryActivity(BaseModel):
    daily_queries: list[DailyQueryCount]
    retrieval_modes: dict[Mode, int]
    citation_coverage: dict[Literal["verified", "partial", "insufficient"], int]
    average_response_ms: float | None
    response_count: int


class Health(BaseModel):
    status: Literal["healthy", "degraded"]
    services: dict[str, Literal["up", "down"]]
