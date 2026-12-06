from pathlib import Path

from pydantic import BaseModel, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class RuntimeSettings(BaseModel):
    chunk_size: int = Field(500, ge=100, le=1500)
    chunk_overlap: int = Field(100, ge=0)
    top_k: int = Field(5, ge=1, le=30)
    retrieval_candidates: int = Field(20, ge=1, le=100)
    rrf_k: int = Field(60, ge=1, le=500)
    semantic_weight: float = Field(1.0, gt=0, le=10)
    keyword_weight: float = Field(1.0, gt=0, le=10)
    semantic_min_score: float = Field(0.25, ge=0, le=1)
    rerank_enabled: bool = True
    rerank_candidates: int = Field(12, ge=1, le=30)
    ollama_model: str = Field("llama3.2:1b", min_length=1, max_length=120)
    ollama_timeout: float = Field(120, ge=1, le=300)
    context_window: int = Field(4096, ge=2048, le=8192)
    generation_tokens: int = Field(128, ge=64, le=512)
    history_turns: int = Field(3, ge=0, le=10)

    @model_validator(mode="after")
    def validate_overlap(self):
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be less than chunk_size")
        return self

    @field_validator("ollama_model")
    @classmethod
    def local_model(cls, value: str) -> str:
        value = value.strip()
        if not value or value.lower().endswith((":cloud", "-cloud")):
            raise ValueError("Select a local Ollama model")
        return value


class Settings(RuntimeSettings, BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="KF_", env_file=ROOT / ".env", extra="ignore"
    )

    database_url: str = "postgresql+psycopg://knowledgeforge:knowledgeforge_local@127.0.0.1:5432/knowledgeforge"
    qdrant_url: str = "http://127.0.0.1:6333"
    qdrant_collection: str = "knowledgeforge_minilm_v1"
    ollama_url: str = "http://127.0.0.1:11434"
    upload_dir: Path = ROOT / "backend/data/uploads/managed"
    evaluation_dir: Path | None = None
    max_extracted_chars: int = Field(2_000_000, ge=1000)
    max_chunks: int = Field(10_000, ge=1)
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    reranker_model: str = "cross-encoder/ms-marco-MiniLM-L6-v2"
    embedding_batch_size: int = Field(16, ge=1, le=64)
    rerank_batch_size: int = Field(8, ge=1, le=32)
    torch_threads: int = Field(2, ge=1, le=8)
    service_timeout: float = Field(5, ge=1, le=60)
    cors_origins: list[str] = Field(default_factory=list)

    def runtime_defaults(self) -> dict:
        return self.model_dump(include=set(RuntimeSettings.model_fields))


MAX_UPLOAD_BYTES = 10 * 1024 * 1024
