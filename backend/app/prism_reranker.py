"""Sarvam Prism choice reranker.

POST https://api.sarvam.ai/v2/systemone
model = sarvam-prism
One choice question over surviving candidates. Prism returns a probability for
every option and generates no text. The UI shows only the top 3.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sarvamai import AsyncSarvamAI

from .config import Settings, get_settings
from .providers.base import ExpansionContext

TOP_K = 3
QUESTION_ID = "best_expansion"


@dataclass
class RerankResult:
    candidates: list[dict]
    reranker: str
    reranker_fallback: bool


def _candidate_description(candidate: dict) -> str:
    native = str(candidate.get("native_text") or "").strip()
    roman = str(candidate.get("romanized_text") or "").strip()
    gloss = str(candidate.get("english_gloss") or "").strip()
    parts = [p for p in (native, roman, gloss) if p]
    return " | ".join(parts) or "candidate"


def select_top(candidates: list[dict], probabilities: dict[str, float] | None, limit: int = TOP_K) -> list[dict]:
    """Sort by Prism probability when available and keep at most limit candidates."""
    ranked = [dict(c) for c in candidates]
    if probabilities:
        def prob(item: dict) -> float:
            option_id = str(item.get("_option_id") or "")
            return float(probabilities.get(option_id, 0.0))

        ranked.sort(key=prob, reverse=True)
        for item in ranked:
            option_id = str(item.get("_option_id") or "")
            if option_id in probabilities:
                item["confidence"] = float(probabilities[option_id])
    trimmed = ranked[:limit]
    for item in trimmed:
        item.pop("_option_id", None)
    return trimmed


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
        return RerankResult(candidates=working[:TOP_K], reranker="skipped", reranker_fallback=False)

    if not settings.api_key_configured:
        # Demo mode has no Prism call. Keep generator/filter order and mark fallback.
        return RerankResult(
            candidates=select_top(working, None),
            reranker="generator_order",
            reranker_fallback=True,
        )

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
                "Which candidate is the sentence the AAC user most likely meant, "
                "given the conversation partner, what the user already said, "
                "their personal vocabulary, the language, and the gaze-typed keys?"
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
        answer = response.answers[QUESTION_ID]
        probabilities = dict(answer.probabilities)
        if not probabilities:
            raise ValueError("Prism returned no probabilities")
        return RerankResult(
            candidates=select_top(working, probabilities),
            reranker="prism",
            reranker_fallback=False,
        )
    except Exception:
        for item in working:
            item.pop("_option_id", None)
        return RerankResult(
            candidates=select_top(working, None),
            reranker="generator_order",
            reranker_fallback=True,
        )
