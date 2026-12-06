import io
from pathlib import Path
from uuid import uuid4

import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from qdrant_client import QdrantClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from backend.app.core.config import Settings
from backend.main import create_app


def pytest_addoption(parser):
    parser.addoption("--live", action="store_true", help="run tests against local PostgreSQL, Qdrant and Ollama")


def pytest_collection_modifyitems(config, items):
    if not config.getoption("--live"):
        for item in items:
            if "live" in item.keywords:
                item.add_marker(pytest.mark.skip(reason="requires --live and local services"))


@pytest.fixture
def pdf_bytes():
    writer = PdfWriter()
    font = writer._add_object(DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    }))
    for passage in (
        "Kestrel Outpost first opened in 2032.",
        "The Kestrel Outpost inspection beacon is violet.",
    ):
        page = writer.add_blank_page(width=612, height=792)
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
        })
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 40 720 Td ({passage}) Tj ET".encode())
        page[NameObject("/Contents")] = writer._add_object(stream)
    target = io.BytesIO()
    writer.write(target)
    return target.getvalue()


@pytest.fixture
def docx_bytes():
    document = Document()
    document.add_paragraph("The Fenwick Pier buoy is silver.")
    cells = document.add_table(rows=1, cols=2).rows[0].cells
    cells[0].text, cells[1].text = "Buoy code", "FW-BY-287"
    target = io.BytesIO()
    document.save(target)
    return target.getvalue()


@pytest.fixture(scope="session")
def sample_dir():
    return Path(__file__).resolve().parents[1] / "samples/alderspan"


@pytest.fixture(scope="session")
def live_client(tmp_path_factory):
    base = Settings()
    identifier = f"kf_test_{uuid4().hex}"
    engine = create_engine(base.database_url)
    with engine.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{identifier}"'))
    url = make_url(base.database_url).update_query_dict({"options": f"-csearch_path={identifier}"})
    settings = base.model_copy(update={
        "database_url": url.render_as_string(hide_password=False),
        "qdrant_collection": identifier, "upload_dir": tmp_path_factory.mktemp("managed"),
        "embedding_batch_size": 2, "chunk_size": 500, "chunk_overlap": 100,
        "rerank_enabled": True, "ollama_model": "llama3.2:1b",
    })
    try:
        with TestClient(create_app(settings)) as client:
            health = client.get("/health")
            assert health.status_code == 200, health.text
            yield client, settings
    finally:
        with engine.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{identifier}" CASCADE'))
        engine.dispose()
        client = QdrantClient(url=base.qdrant_url)
        try:
            client.delete_collection(identifier)
        finally:
            client.close()
