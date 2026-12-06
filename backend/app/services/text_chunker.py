import re
from bisect import bisect_right
from collections.abc import Iterator
from dataclasses import dataclass

SENTENCE_END = re.compile(r"""[.!?]+["'”’)]*(?=\s|$)|\n+""")


@dataclass(frozen=True)
class TextSpan:
    start: int
    end: int
    text: str


def chunk_spans(text: str, chunk_size: int = 500, overlap: int = 100) -> Iterator[TextSpan]:
    if chunk_size <= 0 or not 0 <= overlap < chunk_size:
        raise ValueError("Invalid chunk size or overlap")

    boundaries = [match.end() for match in SENTENCE_END.finditer(text)]
    start = 0
    while start < len(text):
        hard_end = min(start + chunk_size, len(text))
        end = hard_end
        if hard_end < len(text):
            boundary = bisect_right(boundaries, hard_end) - 1
            minimum_end = start + max(chunk_size // 2, overlap + 1)
            if boundary >= 0 and boundaries[boundary] >= minimum_end:
                end = boundaries[boundary]
            else:
                # Fall back to a word boundary for long sentences, and hard-wrap long tokens.
                word_end = text.rfind(" ", minimum_end, hard_end + 1)
                if word_end >= minimum_end:
                    end = word_end
        yield TextSpan(start, end, text[start:end])
        if end >= len(text):
            break
        start = end - overlap


def chunk_text(text: str, chunk_size: int = 500, overlap: int = 100) -> list[str]:
    return [span.text for span in chunk_spans(text, chunk_size, overlap)]
