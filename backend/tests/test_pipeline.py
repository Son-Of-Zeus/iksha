"""Unit tests for the Iksha expansion pipeline."""

from __future__ import annotations

import os

import pytest
from fastapi.testclient import TestClient

from app.errors import UpstreamError
from app.phonetic import match_keys, phonetic_skeleton
from app.prism_reranker import rerank_candidates, select_top
from app.providers.base import ExpansionContext, GeneratedCandidate
from app.providers.sarvam_105b import parse_candidates


def test_hindi_initials_match_mujhe_paani_chahiye() -> None:
    result = match_keys("m p c", "mujhe paani chahiye")
    assert result.passed
    assert result.score >= 0.9
    assert result.matched_tokens == 3


def test_tamil_initials_match_enakku_thanneer_vendum() -> None:
    result = match_keys("e t v", "enakku thanneer vendum")
    assert result.passed
    assert result.matched_tokens == 3


def test_fuzzy_t_th_d_romanization() -> None:
    assert phonetic_skeleton("thanneer") == phonetic_skeleton("tanneer")
    assert phonetic_skeleton("thanneer") == phonetic_skeleton("danneer")
    assert match_keys("e t v", "enakku danneer vendum").passed
    assert match_keys("e d v", "enakku thanneer vendum").passed
    assert match_keys("e th v", "enakku thanneer vendum").passed


def test_spelled_hint_word_paani() -> None:
    result = match_keys("m paani c", "mujhe paani chahiye")
    assert result.passed
    assert match_keys("m pani c", "mujhe paani chahiye").passed
    # A spelled hint that does not match the middle word should fail.
    assert not match_keys("m chai c", "mujhe paani chahiye").passed


def test_english_initials() -> None:
    result = match_keys("j a l c t a", "just a little coffee thanks a lot")
    assert result.passed
    assert result.matched_tokens == 6


def test_unrelated_candidate_fails() -> None:
    result = match_keys("m p c", "please open the window")
    assert not result.passed


class _Answer:
    def __init__(self, probabilities: dict[str, float]) -> None:
        self.probabilities = probabilities
        self.choice = max(probabilities, key=probabilities.get)
        self.confidence = probabilities[self.choice]


class _Response:
    def __init__(self, probabilities: dict[str, float]) -> None:
        self.answers = {"best_expansion": _Answer(probabilities)}


class _Decisions:
    def __init__(self, probabilities: dict[str, float]) -> None:
        self.probabilities = probabilities
        self.calls: list[dict] = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        return _Response(self.probabilities)


class _Client:
    def __init__(self, probabilities: dict[str, float]) -> None:
        self.decisions = _Decisions(probabilities)


def _five_candidates() -> list[dict]:
    return [
        {"native_text": "one", "romanized_text": "one", "english_gloss": "1"},
        {"native_text": "two", "romanized_text": "two", "english_gloss": "2"},
        {"native_text": "three", "romanized_text": "three", "english_gloss": "3"},
        {"native_text": "four", "romanized_text": "four", "english_gloss": "4"},
        {"native_text": "five", "romanized_text": "five", "english_gloss": "5"},
    ]


@pytest.mark.asyncio
async def test_prism_sorts_and_truncates_to_top_3(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "test-key-not-real")
    from app.config import get_settings

    # Probabilities intentionally disagree with generator order.
    # c0=one 0.05, c1=two 0.40, c2=three 0.10, c3=four 0.30, c4=five 0.15
    client = _Client({"c0": 0.05, "c1": 0.40, "c2": 0.10, "c3": 0.30, "c4": 0.15})
    context = ExpansionContext(keys="o", language="english")
    result = await rerank_candidates(context, _five_candidates(), settings=get_settings(), client=client)

    assert result.reranker == "prism"
    assert [c["native_text"] for c in result.candidates] == ["two", "four", "five"]
    assert len(result.candidates) == 3
    assert "one" not in [c["native_text"] for c in result.candidates]
    assert "three" not in [c["native_text"] for c in result.candidates]
    call = client.decisions.calls[0]
    assert call["model"] == "sarvam-prism"
    assert call["questions"]["best_expansion"]["type"] == "choice"
    assert set(call["state"]) == {"partner", "already_said", "keys", "vocabulary", "language"}


@pytest.mark.asyncio
async def test_prism_rejects_missing_probabilities(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "test-key-not-real")
    with pytest.raises(UpstreamError, match="invalid ranking probabilities"):
        await rerank_candidates(
            ExpansionContext(keys="o", language="english"),
            _five_candidates(),
            client=_Client({"c0": 1.0}),
        )


def test_candidate_parser_keeps_complete_rows_with_legacy_names() -> None:
    result = parse_candidates(
        'Text before {"sentences":[{"native":"Hello","romanized":"hello"},'
        '{"native":"Missing romanized text"},{"romanized":"missing native text"}]}'
    )
    assert result == [GeneratedCandidate("Hello", "hello", "")]


def test_select_top_drops_bottom_two() -> None:
    items = _five_candidates()
    for index, item in enumerate(items):
        item["_option_id"] = f"c{index}"
    ranked = select_top(items, {"c0": 0.01, "c1": 0.02, "c2": 0.50, "c3": 0.20, "c4": 0.27})
    assert [c["native_text"] for c in ranked] == ["three", "five", "four"]
    assert len(ranked) == 3


@pytest.mark.asyncio
async def test_prism_skipped_when_fewer_than_two_survive(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "test-key-not-real")
    from app.config import get_settings

    client = _Client({"c0": 1.0})
    context = ExpansionContext(keys="m p c", language="hindi")
    result = await rerank_candidates(
        context,
        [{"native_text": "मुझे पानी चाहिए", "romanized_text": "mujhe paani chahiye", "english_gloss": "I want water"}],
        settings=get_settings(),
        client=client,
    )
    assert result.reranker == "skipped"
    assert len(result.candidates) == 1
    assert client.decisions.calls == []


def test_health_endpoint() -> None:
    from app.main import app

    client = TestClient(app)
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "api_key_configured" in body
    assert "message" in body


def test_expand_missing_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "")
    from app.main import app

    client = TestClient(app)
    response = client.post("/api/expand", json={"keys": "m p c", "language": "hindi"})
    assert response.status_code == 503
    assert "SARVAM_API_KEY" in response.json()["detail"]


def test_expand_route_mocked_returns_top_3(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "test-key-not-real")

    generated = [
        GeneratedCandidate("मुझे पानी चाहिए", "mujhe paani chahiye", "I want water"),
        GeneratedCandidate("मुझे पानी दो", "mujhe paani do", "Give me water"),
        GeneratedCandidate("मुझे फल चाहिए", "mujhe phal chahiye", "I want fruit"),
        GeneratedCandidate("मुझे पेन चाहिए", "mujhe pen chahiye", "I want a pen"),
        GeneratedCandidate("मुझे पंख चाहिए", "mujhe pankh chahiye", "I want a fan"),
        GeneratedCandidate("please open the window", "please open the window", "please open the window"),
    ]

    async def fake_generate(self, context):  # noqa: ANN001
        return generated

    async def fake_rerank(context, candidates, settings=None, client=None):  # noqa: ANN001
        from app.prism_reranker import RerankResult

        # Reverse the surviving order so the route still truncates to 3.
        ordered = list(reversed(candidates))
        for index, item in enumerate(ordered):
            item["confidence"] = round(0.9 - index * 0.1, 2)
        return RerankResult(candidates=ordered[:3], reranker="prism")

    monkeypatch.setattr(
        "app.providers.sarvam_105b.HostedSarvam105BProvider.generate_candidates",
        fake_generate,
    )
    monkeypatch.setattr("app.main.rerank_candidates", fake_rerank)

    from app.main import app

    client = TestClient(app)
    response = client.post(
        "/api/expand",
        json={
            "keys": "m p c",
            "partner": "Kya chahiye?",
            "already_said": [],
            "vocabulary": ["Amma"],
            "language": "hindi",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["candidates"]) == 3
    assert body["reranker"] == "prism"
    assert all(item["native_text"] for item in body["candidates"])
    romanized = [item["romanized_text"] for item in body["candidates"]]
    assert "please open the window" not in romanized


def test_speech_routes_require_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SARVAM_API_KEY", "")
    from app.main import app

    client = TestClient(app)
    responses = [
        client.post("/api/stt", files={"file": ("clip.webm", b"audio", "audio/webm")}),
        client.post("/api/tts", json={"text": "Hello", "language": "english"}),
    ]
    for response in responses:
        assert response.status_code == 503
        assert "SARVAM_API_KEY" in response.json()["detail"]


def test_reciprocal_question_matches_new_initials() -> None:
    from app.phonetic import filter_candidates

    choices = [{"romanized_text": "main theek hoon"}, {"romanized_text": "aap kaise hain"}]
    answer, fallback = filter_candidates("m t h", choices)
    assert not fallback
    assert [row["romanized_text"] for row in answer] == ["main theek hoon"]
    followup, fallback = filter_candidates("a k h", choices)
    assert not fallback
    assert [row["romanized_text"] for row in followup] == ["aap kaise hain"]
