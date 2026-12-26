"""Sarvam Prism choice reranker.

POST https://api.sarvam.ai/v2/systemone
model = sarvam-prism
One choice question over surviving candidates. Prism returns a probability for
every option and generates no text. The UI shows only the top 3.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from sarvamai import AsyncSarvamAI

from .config import Settings, get_settings
from .errors import ConfigError, UpstreamError
from .providers.base import ExpansionContext

TOP_K = 3
QUESTION_ID = "best_expansion"


@dataclass
class RerankResult:
    candidates: list[dict]
    reranker: Literal["prism", "skipped"]


def _candidate_description(candidate: dict) -> str:
    native = str(candidate.get("native_text") or "").strip()
    roman = str(candidate.get("romanized_text") or "").strip()
    gloss = str(candidate.get("english_gloss") or "").strip()
    parts = [p for p in (native, roman, gloss) if p]
    return " | ".join(parts) or "candidate"


def select_top(candidates: list[dict], probabilities: dict[str, float], limit: int = TOP_K) -> list[dict]:
    """Sort by Prism probability and keep at most limit candidates."""
    ranked = sorted(candidates, key=lambda item: probabilities[item["_option_id"]], reverse=True)
    top = [dict(item) for item in ranked[:limit]]
    for item in top:
        item["confidence"] = probabilities[item.pop("_option_id")]
    return top


async def rerank_candidates(
    context: ExpansionContext,
    candidates: list[dict],
    settings: Settings | None = None,
    client: Any | None = None,
) -> RerankResult:
    settings = settings or get_settings()
    working = [dict(c) for c in candidates]

    if len(working) < 2:
        for item in working:
            item.pop("_option_id", None)
        return RerankResult(candidates=working, reranker="skipped")

    if not settings.api_key_configured:
        raise ConfigError("SARVAM_API_KEY is not configured. Add it to .env.")

    criteria: dict[str, str] = {}
    for index, item in enumerate(working):
        option_id = f"c{index}"
        item["_option_id"] = option_id
        criteria[option_id] = _candidate_description(item)

    state = {
        "partner": context.partner,
        "already_said": context.already_said,
        "keys": context.keys,
        "vocabulary": context.vocabulary,
        "language": context.language,
    }
    questions = {
        QUESTION_ID: {
            "type": "choice",
            "instructions": (
                "Choose the most likely sentence matching the current keys in order. "
                "Use language, vocabulary and any current partner message to resolve ties. "
                "Already_said is completed speech. An empty partner permits a new topic "
                "or a follow-up question, including asking the same question back."
            ),
            "criteria": criteria,
        }
    }

    try:
        prism = client or AsyncSarvamAI(api_subscription_key=settings.sarvam_api_key)
        response = await prism.decisions.create(
            model="sarvam-prism",
            state=state,
            questions=questions,
        )
    except Exception as exc:
        raise UpstreamError("Sarvam Prism could not rank the suggestions. Try again.") from exc

    try:
        answer = response.answers[QUESTION_ID]
        probabilities = {option: float(value) for option, value in answer.probabilities.items()}
    except (AttributeError, KeyError, TypeError, ValueError) as exc:
        raise UpstreamError("Sarvam Prism returned invalid ranking probabilities.") from exc
    if probabilities.keys() != criteria.keys() or any(
        not 0 <= value <= 1 for value in probabilities.values()
    ):
        raise UpstreamError("Sarvam Prism returned invalid ranking probabilities.")
    return RerankResult(candidates=select_top(working, probabilities), reranker="prism")
