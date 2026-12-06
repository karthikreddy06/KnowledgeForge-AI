from sqlalchemy.orm import Session

from .config import RuntimeSettings, Settings
from .database import Database
from ..models import State
from ..services.chat import Chat
from ..services.ingestion import Ingestion
from ..services.ml import LocalModels
from ..services.ollama import Ollama
from ..services.retrieval import Retrieval
from ..services.vectors import VectorStore


class Services:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.db = Database(settings.database_url, settings.service_timeout)
        self.models = LocalModels(settings)
        self.vectors = VectorStore(settings)
        self.ollama = Ollama(settings)
        self.ingestion = Ingestion(settings, self.db, self.models, self.vectors)
        self.retrieval = Retrieval(self.db, self.models, self.vectors)
        self.chat = Chat(self.db, self.retrieval, self.ollama)

    def runtime(self, session: Session | None = None) -> RuntimeSettings:
        if session is None:
            with self.db.sessions() as owned_session:
                return self.runtime(owned_session)
        state = session.get(State, 1)
        return RuntimeSettings.model_validate({**self.settings.runtime_defaults(), **state.overrides})

    def runtime_after_initialization(self) -> RuntimeSettings:
        self.db.initialize()
        return self.runtime()
