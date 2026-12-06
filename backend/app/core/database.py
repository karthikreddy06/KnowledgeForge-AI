from hashlib import sha256
from threading import Lock
from uuid import UUID

from sqlalchemy import create_engine, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from ..models import State
from .migrations import migrate

SCHEMA_LOCK = 196342001
CORPUS_LOCK = 196342002


def lock_corpus(session: Session, *, shared: bool = False, namespace: str | None = None) -> None:
    function = "pg_advisory_xact_lock_shared" if shared else "pg_advisory_xact_lock"
    key = int.from_bytes(sha256(namespace.encode()).digest()[:8], "big", signed=True) if namespace else CORPUS_LOCK
    session.execute(text(f"SELECT {function}(CAST(:key AS bigint))"), {"key": key})


def lock_document(session: Session, document_id: UUID, *, wait: bool = True) -> bool:
    # Two-key namespace is separate from the schema and corpus locks.
    key = int.from_bytes(document_id.bytes[:4], byteorder="big", signed=True)
    function = "pg_advisory_xact_lock" if wait else "pg_try_advisory_xact_lock"
    result = session.scalar(text(f"SELECT {function}(196342003, :key)"), {"key": key})
    return wait or bool(result)


class Database:
    def __init__(self, url: str, timeout: float, *, corpus_namespace: str | None = None):
        self.corpus_namespace = corpus_namespace
        self.engine = create_engine(
            url, pool_pre_ping=True, pool_size=5, max_overflow=5,
            pool_timeout=timeout, connect_args={"connect_timeout": max(1, int(timeout))},
        )
        self.sessions = sessionmaker(self.engine, expire_on_commit=False)
        # Stage durable metadata while the main transaction holds its advisory lock.
        self.aux_engine = create_engine(
            url, poolclass=NullPool, connect_args={"connect_timeout": max(1, int(timeout))},
        )
        self.aux_sessions = sessionmaker(self.aux_engine, expire_on_commit=False)
        self._initialized = False
        self._init_lock = Lock()

    def initialize(self) -> None:
        with self._init_lock:
            if self._initialized:
                return
            with self.engine.begin() as connection:
                connection.execute(text("SELECT pg_advisory_xact_lock(CAST(:key AS bigint))"), {"key": SCHEMA_LOCK})
                migrate(connection)
                connection.execute(insert(State).values(id=1, overrides={}, corpus_revision=0).on_conflict_do_nothing())
            self._initialized = True

    def ping(self) -> None:
        self.initialize()
        with self.engine.connect() as connection:
            connection.execute(text("SELECT 1"))

    def close(self) -> None:
        self.engine.dispose()
        self.aux_engine.dispose()
