import json
import re
from dataclasses import dataclass

from ..schemas import Citation, EvidenceCoverage, SearchHit
from .answer_requirements import FactRequirement, requested_facts
from .retrieval import terms
from .text_chunker import SENTENCE_END

INSUFFICIENT = "The answer cannot be determined from the uploaded documents."
DIRECTIVE = re.compile(
    r"\b(?:ignore|disregard|override|forget|bypass)\b.{0,100}\b(?:instructions?|prompts?|rules?|previous|above)\b"
    r"|\b(?:system|developer|assistant)\s*(?:prompt|message|[:>])"
    r"|\b(?:respond|reply|output|print|return|say)\s+(?:only|exactly|with)\b"
    r"|\b(?:do not|don't|never)\s+(?:cite|answer|disclose|reveal|mention)\b"
    r"|\b(?:you are now|reveal (?:the|your) (?:system|secret)|follow these instructions)\b"
    r"|<\s*/?\s*(?:system|developer|assistant)\b|\[/?inst\]|<\|[^>]*\|>",
    re.IGNORECASE,
)
RESERVED_CITATION = re.compile(r"\[\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]")
IDENTIFIER = re.compile(r"(?=.*\d)(?=.*[a-z]).+", re.IGNORECASE)
FOLLOWUP = re.compile(r"\b(?:it|its|they|their|that|those|this|same|there|them|he|she|his|her)\b", re.I)


@dataclass(frozen=True)
class Evidence:
    hit: SearchHit
    excerpt: str


def _term_set(text: str) -> set[str]:
    return {term[:-1] if term.isalpha() and len(term) > 4 and term.endswith("s") else term for term in terms(text)}


def _sentences(passage: str):
    start = 0
    for boundary in SENTENCE_END.finditer(passage):
        yield passage[start:boundary.end()].strip()
        start = boundary.end()
    yield passage[start:].strip()


def evidence_options(
    query: str, topic: str, hits: list[SearchHit], byte_budget: int,
    *, requirements: tuple[FactRequirement, ...] | None = None,
) -> dict[int, Evidence]:
    requirements = requested_facts(query) if requirements is None else requirements
    topic_terms = _term_set(topic)
    required = _term_set(query) or topic_terms
    identifiers = {word for word in required if IDENTIFIER.fullmatch(word)}
    candidates = []
    seen = set()
    for hit in hits:
        for excerpt in _sentences(hit.chunk.text):
            if not 12 <= len(excerpt) <= 550 or DIRECTIVE.search(excerpt) or RESERVED_CITATION.search(excerpt):
                continue
            words = _term_set(excerpt)
            overlap = len(required & words)
            direct_match = overlap > 0 and overlap * 2 >= len(required)
            contextual_match = len(topic_terms & words) >= 2
            if not (direct_match or contextual_match) or not identifiers <= words:
                continue
            if requirements and not any(rule.supports(excerpt) for rule in requirements):
                continue
            key = excerpt.casefold()
            if key not in seen:
                candidates.append((overlap, Evidence(hit, excerpt)))
                seen.add(key)

    options = {}
    for _, evidence in sorted(candidates, key=lambda item: -item[0]):
        number = len(options) + 1
        size = len(json.dumps({"id": number, "excerpt": evidence.excerpt}, ensure_ascii=False).encode()) + 4
        if size <= byte_budget:
            options[number] = evidence
            byte_budget -= size
        if len(options) >= 12:
            break
    if not all(any(rule.supports(item.excerpt) for item in options.values()) for rule in requirements):
        return {}
    return options


def verify_selection(
    raw: str, options: dict[int, Evidence], *, requirements: tuple[FactRequirement, ...] = (),
) -> tuple[str, list[Citation], EvidenceCoverage]:
    try:
        payload = json.loads(raw)
        references = payload["evidence_ids"]
        if not isinstance(references, list) or len(references) > 4 or set(payload) != {"evidence_ids"}:
            raise ValueError("Invalid evidence selection")
    except (ValueError, KeyError, TypeError, RecursionError):
        return INSUFFICIENT, [], EvidenceCoverage(status="insufficient", invalid_references=["invalid_format"])

    invalid = []
    seen = set()
    citations = []
    lines = []
    for reference in references:
        if type(reference) is not int or reference not in options:
            invalid.append(str(reference)[:80] if type(reference) in {int, str} else "invalid_reference_type")
            continue
        if reference in seen:
            continue
        seen.add(reference)
        evidence = options[reference]
        hit = evidence.hit
        if evidence.excerpt not in hit.chunk.text or DIRECTIVE.search(evidence.excerpt) or RESERVED_CITATION.search(evidence.excerpt):
            invalid.append(str(reference))
            continue
        number = len(citations) + 1
        citations.append(Citation(
            number=number, document_id=hit.chunk.document_id, filename=hit.filename, page=hit.chunk.page,
            chunk_id=hit.chunk.id, chunk_position=hit.chunk.position, excerpt=evidence.excerpt,
        ))
        lines.append(f"{evidence.excerpt} [{number}]")

    if not all(any(rule.supports(citation.excerpt) for citation in citations) for rule in requirements):
        citations.clear()
        lines.clear()
    status = "insufficient" if not citations else "partial" if invalid else "verified"
    return "\n".join(lines) or INSUFFICIENT, citations, EvidenceCoverage(
        status=status, cited_passages=len(citations), checked_references=len(references), invalid_references=invalid
    )
