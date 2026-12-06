"""Conservative evidence checks for explicitly requested, recognizable facts."""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class FactRequirement:
    question: re.Pattern[str]
    evidence: tuple[re.Pattern[str], ...]

    def supports(self, excerpt: str) -> bool:
        return all(pattern.search(excerpt) for pattern in self.evidence)


def _rule(question: str, *evidence: str) -> FactRequirement:
    return FactRequirement(re.compile(question, re.I), tuple(re.compile(pattern, re.I) for pattern in evidence))


_NUMBER = r"\b(?:\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|half|fifteen|twenty)\s*"
_MONEY = (
    r"(?:[$€£₹]\s*\d|\b(?:USD|EUR|GBP|INR)\s*\d|\d\s*(?:USD|EUR|GBP|INR|dollars?|euros?|pounds?|rupees?)\b"
    r"|\b(?:free of charge|no charge|no fees?|complimentary)\b)"
)
_COST = r"(?:fees?|prices?|pricing|costs?|tariffs?|fares?|charges?)"
_DURATION = r"(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)"
# These rules apply to explicit factual requests. For example, a date in a correct
# receiving schedule is not a monetary amount or a charge for receiving.
_RULES = (
    _rule(
        rf"\b(?:what|which)\s+(?:is|are|was|were)\b.{{0,70}}\b{_COST}\b|\bhow much\b.{{0,84}}\b(?:cost|pay|charge)\b",
        rf"\b(?:{_COST}|rates?|free|complimentary|pay|payment)\b", _MONEY,
    ),
    _rule(r"\b(?:phone|telephone|mobile|hotline)\s+number\b", r"(?<!\d)(?:\+?\d[(). \t-]*){7,15}(?!\d)"),
    _rule(r"\b(?:email|e-mail)\s+address\b", r"\b[^\s@]+@[^\s@]+\.[a-z]{2,}\b"),
    _rule(r"\bserial\s+number\b", r"\b(?:serial\b|s/n\b)", r"\b(?=[\w-]*\d)[a-z0-9][a-z0-9-]+\b"),
    _rule(
        r"\b(?:file\s+format|filename\s+extension)\b",
        r"\b(?:format|extension|CSV|JSON|XML|PDF|XLSX|TXT|DOCX|HTML|YAML|TSV|ZIP|PNG|JPEG|MP4|Parquet)\b",
    ),
    _rule(
        r"\b(?:power\s+(?:draw|consumption|rating)|watts?|kilowatts?|milliwatts?)\b",
        _NUMBER + r"(?:[kKmM]?W|(?:kilo|milli)?watts?)\b",
    ),
    _rule(
        r"\b(?:maximum\s+(?:load|weight)|how much weight|weight limit|weighs?)\b",
        _NUMBER + r"(?:kg|g|mg|lbs?|oz|kilograms?|grams?|pounds?|ounces?|tonnes?)\b",
    ),
    _rule(
        r"\b(?:diameter|radius|circumference|thickness|width|height)\b",
        _NUMBER + r"(?:mm|cm|m|km|inches?|millimet(?:er|re)s?|centimet(?:er|re)s?|met(?:er|re)s?|feet|foot)\b",
    ),
    _rule(r"\b(?:how many\s+seconds?\b.{0,35}\bapart|how often|time between)\b", _NUMBER + _DURATION + r"\b",
          r"\b(?:apart|every|interval|frequency|repeats?|per)\b"),
    _rule(r"\b(?:how\s+(?:many|long)|what\s+is\s+the\s+recharge\s+time)\b.{0,100}\brecharg\w*\b|"
          r"\brecharge\s+(?:time|duration)\b", _NUMBER + _DURATION + r"\b", r"\b(?:recharg\w*|fully charg\w*)\b"),
)


def requested_facts(question: str) -> tuple[FactRequirement, ...]:
    return tuple(rule for rule in _RULES if rule.question.search(question))
