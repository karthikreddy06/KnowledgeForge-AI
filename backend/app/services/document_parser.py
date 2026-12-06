import re
import unicodedata
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from zipfile import ZipFile

from docx import Document
from docx.table import Table
from pypdf import PdfReader

ALLOWED_TYPES = {".pdf", ".docx", ".txt"}
MAX_DOCX_EXPANDED_BYTES = 40 * 1024 * 1024


@dataclass(frozen=True)
class Page:
    number: int | None
    text: str


def _raw_pages(path: Path) -> Iterator[Page]:
    match path.suffix.lower():
        case ".pdf":
            with path.open("rb") as file:
                reader = PdfReader(file)
                for number, page in enumerate(reader.pages, 1):
                    yield Page(number, page.extract_text() or "")
        case ".docx":
            with ZipFile(path) as archive:
                entries = archive.infolist()
                if len(entries) > 2000 or sum(item.file_size for item in entries) > MAX_DOCX_EXPANDED_BYTES:
                    raise ValueError("Expanded DOCX exceeds limits")
                if "word/document.xml" not in archive.namelist():
                    raise ValueError("Invalid DOCX package")
            document = Document(path)
            for block in document.iter_inner_content():
                if isinstance(block, Table):
                    for row in block.rows:
                        yield Page(None, " | ".join(cell.text for cell in row.cells))
                else:
                    yield Page(None, block.text)
        case ".txt":
            yield Page(None, path.read_text(encoding="utf-8-sig"))
        case _:
            raise ValueError("Unsupported file format")


def clean_text(text: str) -> str:
    if "\x00" in text:
        raise ValueError("Binary content in text")
    normalized = unicodedata.normalize("NFC", text).replace("\r\n", "\n").replace("\r", "\n")
    normalized = "".join(
        char for char in normalized
        if char in "\n\t" or unicodedata.category(char) not in {"Cc", "Cf", "Cs"}
    )
    lines = [re.sub(r"[^\S\n]+", " ", line).strip() for line in normalized.split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def extract_pages(file_path: str | Path, max_chars: int = 2_000_000) -> list[Page]:
    pages = []
    total_chars = 0
    for page in _raw_pages(Path(file_path)):
        total_chars += len(page.text) + 1
        if total_chars > max_chars:
            raise ValueError("Extracted document exceeds character limit")
        pages.append(Page(page.number, clean_text(page.text)))
    if not any(page.text for page in pages):
        raise ValueError("No readable text found")
    if pages[0].number is None:
        return [Page(None, "\n".join(page.text for page in pages))]
    return pages


def extract_text(file_path: str) -> str:
    return "\n".join(page.text for page in extract_pages(file_path))
