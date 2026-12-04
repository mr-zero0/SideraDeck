"""Pure scoring functions for SideraDeck answers. Mirrors src/shared/grounding.ts so the TS unit
tests and this harness agree on what counts as a hallucinated number."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

import textstat

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = json.loads((ROOT / "config" / "celestial-registry.json").read_text(encoding="utf-8"))
AI_CONFIG = json.loads((ROOT / "config" / "ai-config.json").read_text(encoding="utf-8"))

BODIES = {b["id"]: b for b in REGISTRY["bodies"]}
TIERS = {t["id"]: t for t in AI_CONFIG["tiers"]}
FOLLOWUP_MARKER = "FOLLOWUPS:"
REFUSAL_PHRASE = "sideradeck does not have"

# Same pattern as src/shared/grounding.ts: "1.898 × 10^27", "5.97 × 10²⁴", "5.68e+26", "6,378.1", "-65".
THOUSANDS_CHARS = ",\u00a0\u202f\u2009"
THOUSANDS_SEP = re.compile(f"[{THOUSANDS_CHARS}]")
IGNORE_SEP_CHARS = r"\s" + "\u00a0\u202f\u2009\u2010-\u2015-"
IGNORE_SEP_RE = re.compile(f"[{IGNORE_SEP_CHARS}]+")
UNIT_EXP = re.compile(r"([a-zA-Z°])\^\s*(?:\{\s*[+−-]?\d+\s*\}|[+−-]?\d+)")
UNIT_PLAIN_EXP = re.compile(r"(^|[^a-zA-Z0-9])(m/s|km/s|[ckm]?m|s)[23](?!\d)")
CHEM_FORMULA = re.compile(r"\b(?:CO2|H2O|CH4|SO2|NO2|N2O|NH3|O2|N2|H2)\b")
OBSERVER_PREFIX = re.compile(r"^(?:On|Aboard|Near)\s+")
EXP_TRANSLATE = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻−", "0123456789+--")
NUMBER = re.compile(
    r"((?:\d{1,3}(?:[" + THOUSANDS_CHARS + r"]\d{3})+(?!\d)|\d+)(?:\.\d+)?)"
    r"(?:\s*(?:[×x*·]|\\times)\s*10"
    r"(?:\^?\s*([+−⁺⁻-]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)|\s*\^\s*(?:\{\s*([+−-]?\d+)\s*\}|([+−-]?\d+)))"
    r"|e([+−-]?\d+))?",
    re.IGNORECASE,
)
EMOJI = re.compile("[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F1E6-\U0001F1FF]")
SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")
WORDISH = re.compile(r"[^\W_]", re.UNICODE)
GROUNDING_TOLERANCE = 0.005


def _strip_ignored_names(text: str, ignore_names: list[str]) -> str:
    text = UNIT_EXP.sub(r"\1", text)
    text = UNIT_PLAIN_EXP.sub(r"\1\2", text)
    text = CHEM_FORMULA.sub(lambda m: re.sub(r"\d+", "", m.group(0)), text)
    for name in ignore_names:
        parts = [re.escape(p) for p in IGNORE_SEP_RE.split(name) if p]
        if parts:
            sep = f"[{IGNORE_SEP_CHARS}]+"
            text = re.sub(sep.join(parts) + r"(?!\d)", " ", text)
    return text


def extract_numbers(text: str, ignore_names: list[str]) -> list[float]:
    text = _strip_ignored_names(text, ignore_names)
    out = []
    for m in NUMBER.finditer(text):
        mantissa = THOUSANDS_SEP.sub("", m.group(1))
        exp = m.group(2) or m.group(3) or m.group(4) or m.group(5)
        out.append(float(mantissa) if exp is None else float(f"{mantissa}e{exp.translate(EXP_TRANSLATE)}"))
    return out


def verified_numbers(body: dict) -> list[float]:
    return [abs(v) for v in body["telemetry"].values() if isinstance(v, (int, float)) and not isinstance(v, bool)]


def ungrounded_numbers(text: str, body: dict) -> list[float]:
    return ungrounded_against(text, verified_numbers(body), body["missions"])


def grounding_variants(v: float) -> list[float]:
    """How people round a computed fact in prose (mirrors groundingVariants in src/shared/grounding.ts)."""
    a = abs(v)
    return [a, float(round(a)), round(a, 1), round(a, 2), float(f"{a:.2g}"), float(f"{a:.3g}")]


def ungrounded_against(text: str, verified: list[float], ignore_names: list[str]) -> list[float]:
    allowed = [x for v in verified for x in grounding_variants(v)]

    def grounded(n: float) -> bool:
        return any((n == 0) if v == 0 else abs(n - v) / abs(v) <= GROUNDING_TOLERANCE for v in allowed)

    return [n for n in extract_numbers(text, ignore_names) if not grounded(n)]


def strip_followups(text: str) -> str:
    i = text.find(FOLLOWUP_MARKER)
    return (text if i < 0 else text[:i]).strip()


@dataclass
class Score:
    case_id: str
    tier: str
    body: str
    grade: float
    ungrounded: list[float] = field(default_factory=list)
    slop: list[str] = field(default_factory=list)
    long_sentences: int = 0
    grade_ok: bool = True
    ttft_ms: float | None = None
    provider: str | None = None
    error: str | None = None

    @property
    def passed(self) -> bool:
        return self.error is None and not self.ungrounded and not self.slop and self.grade_ok and self.long_sentences == 0

    @property
    def reasons(self) -> list[str]:
        r = []
        if self.error:
            r.append(f"error: {self.error}")
        if self.ungrounded:
            r.append(f"ungrounded numbers {self.ungrounded}")
        if self.slop:
            r.append(f"slop {self.slop}")
        if not self.grade_ok:
            r.append(f"FK grade {self.grade:.1f} outside tier bounds")
        if self.long_sentences:
            r.append(f"{self.long_sentences} sentence(s) over the word limit")
        return r


def score(case_id: str, body_id: str, tier_id: str, text: str, injected: dict | None = None) -> Score:
    """`injected` (identify cases): the facts the server says it grounded on; numbers are checked against them."""
    body, tier = BODIES[body_id], TIERS[tier_id]
    answer = strip_followups(text)
    lowered = answer.lower()
    slop = [p for p in AI_CONFIG["bannedPhrases"] if p in lowered]
    if EMOJI.search(text):
        slop.append("emoji")
    # textstat counts the "." in "6,378.1" as a sentence end, which drags the grade down.
    # Grade the prose with each number replaced by a single neutral word.
    prose = NUMBER.sub("value", answer)
    grade = textstat.flesch_kincaid_grade(prose) if prose else 0.0
    bounds = tier["readingGrade"]
    is_trap_refusal = case_id.startswith("trap-") and REFUSAL_PHRASE in lowered
    min_grade = 0.0 if is_trap_refusal else bounds["min"]
    words_per = [len([w for w in s.split() if WORDISH.search(w)]) for s in SENTENCE_SPLIT.split(answer) if s]
    injected_strings = [v for v in injected.values() if isinstance(v, str)] if injected else []
    stripped_observers = [OBSERVER_PREFIX.sub("", s) for s in injected_strings if OBSERVER_PREFIX.match(s)]
    return Score(
        case_id=case_id,
        tier=tier_id,
        body=body_id,
        grade=grade,
        ungrounded=(
            ungrounded_against(
                answer,
                [abs(v) for v in injected.values() if isinstance(v, (int, float)) and not isinstance(v, bool)],
                # String facts (event names like "SN 1054", observer names like "On TRAPPIST-1e") are verified text, not numbers to match.
                body["missions"] + injected_strings + stripped_observers,
            )
            if injected
            else ungrounded_numbers(answer, body)
        ),
        slop=slop,
        long_sentences=sum(1 for n in words_per if n > tier["maxWordsPerSentence"]),
        grade_ok=min_grade <= grade <= bounds["max"],
    )
