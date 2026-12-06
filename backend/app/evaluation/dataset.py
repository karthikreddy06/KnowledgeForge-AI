import hashlib
import json
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel, Field, model_validator

from ..core.config import ROOT

DATASET_DIR = ROOT / "evaluation/dataset"


class Passage(BaseModel):
    id: str
    text: str = Field(min_length=12, max_length=500)


class Source(BaseModel):
    id: str
    title: str
    passages: list[Passage] = Field(min_length=1)


class Question(BaseModel):
    id: str
    category: str
    question: str = Field(min_length=1, max_length=1000)
    relevant: dict[str, int]
    expected_answer: str | None


class Dataset(BaseModel):
    title: str
    version: str
    documents: list[Source]
    questions: list[Question]
    digest: str

    @model_validator(mode="after")
    def check_labels(self):
        passages = [passage.id for document in self.documents for passage in document.passages]
        if len(passages) != len(set(passages)) or len(self.documents) != len({doc.id for doc in self.documents}):
            raise ValueError("Dataset document and passage IDs must be unique")
        if len(self.questions) != len({item.id for item in self.questions}):
            raise ValueError("Dataset question IDs must be unique")
        for item in self.questions:
            if not item.relevant.keys() <= set(passages) or not all(1 <= grade <= 3 for grade in item.relevant.values()):
                raise ValueError(f"Invalid evidence labels for {item.id}")
            if bool(item.relevant) != bool(item.expected_answer):
                raise ValueError(f"Expected answer and answerability disagree for {item.id}")
        return self

    def metadata(self) -> dict:
        categories: dict[str, int] = {}
        for item in self.questions:
            categories[item.category] = categories.get(item.category, 0) + 1
        return {
            "title": self.title, "version": self.version, "digest": self.digest,
            "documents": len(self.documents), "passages": sum(len(doc.passages) for doc in self.documents),
            "questions": len(self.questions), "answerable": sum(bool(item.relevant) for item in self.questions),
            "categories": categories,
        }


@lru_cache
def load_dataset(directory: Path = DATASET_DIR) -> Dataset:
    corpus = (directory / "corpus.json").read_bytes()
    questions = (directory / "questions.json").read_bytes()
    digest = hashlib.sha256(corpus + b"\x00" + questions).hexdigest()
    return Dataset.model_validate({**json.loads(corpus), "questions": json.loads(questions), "digest": digest})


def generation_sample(dataset: Dataset, count: int) -> set[str]:
    """Preserve deterministic category coverage with early unanswerable examples."""
    groups: dict[str, list[str]] = {"unanswerable": []}
    for item in dataset.questions:
        key = "unanswerable" if not item.relevant else item.category
        groups.setdefault(key, []).append(item.id)
    order = [
        group[position] for position in range(max(map(len, groups.values())))
        for group in groups.values() if position < len(group)
    ]
    return set(order[:count])
