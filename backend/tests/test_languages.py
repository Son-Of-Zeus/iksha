"""Language coverage: 10 Indian languages + English (plus Hinglish/Tanglish modes)."""

from __future__ import annotations

import typing

import pytest
from fastapi.testclient import TestClient

from app.languages import (
    INDIAN_LANGUAGE_CODES,
    LANGUAGES,
    LanguageMode,
    language_code_for,
    normalize_stt_language_code,
    prompt_language_description,
)
from app.phonetic import filter_candidates, match_keys
from app.providers.sarvam_105b import _format_user
from app.providers.base import ExpansionContext

EXPECTED_CODES = {
    "hindi": "hi-IN",
    "tamil": "ta-IN",
    "telugu": "te-IN",
    "kannada": "kn-IN",
    "malayalam": "ml-IN",
    "bengali": "bn-IN",
    "marathi": "mr-IN",
    "gujarati": "gu-IN",
    "punjabi": "pa-IN",
    "odia": "od-IN",
    "english": "en-IN",
}

# (language, keys, romanized expansion) using typical romanizations per language.
PHONETIC_CASES = [
    ("hindi", "m p c", "mujhe paani chahiye"),
    ("tamil", "e t v", "enakku thanneer vendum"),
    ("telugu", "n n k", "naaku neellu kaavaali"),
    ("kannada", "n n b", "nanage neeru beku"),
    ("malayalam", "e v v", "enikku vellam venam"),
    ("bengali", "a j c", "amar jol chai"),
    ("marathi", "m p p", "mala paani pahije"),
    ("gujarati", "m p j", "mane paani joie"),
    ("punjabi", "m p c", "mainu paani chahida"),
    ("odia", "m p d", "mote paani darkar"),
    ("english", "i w w", "i want water"),
]


def test_registry_covers_ten_indian_languages_plus_english() -> None:
    for mode, code in EXPECTED_CODES.items():
        assert language_code_for(mode) == code
    assert language_code_for("hinglish") == "hi-IN"
    assert language_code_for("tanglish") == "ta-IN"
    assert len(INDIAN_LANGUAGE_CODES) == 10
    assert INDIAN_LANGUAGE_CODES == set(EXPECTED_CODES.values()) - {"en-IN"}
    assert set(typing.get_args(LanguageMode)) == set(LANGUAGES)


def test_codes_match_installed_sarvamai_sdk() -> None:
    from sarvamai.types.text_to_speech_language import TextToSpeechLanguage
    from sarvamai.types.speech_to_text_language import SpeechToTextLanguage

    def literals(annotation: object) -> set[str]:
        found: set[str] = set()
        for arg in typing.get_args(annotation):
            if typing.get_origin(arg) is typing.Literal:
                found.update(typing.get_args(arg))
            elif typing.get_origin(arg) is typing.Union:
                found.update(literals(arg))
        return found

    tts_codes = literals(TextToSpeechLanguage)
    stt_codes = literals(SpeechToTextLanguage)
    for code in EXPECTED_CODES.values():
        assert code in tts_codes, code
        assert code in stt_codes, code
    assert "or-IN" not in tts_codes


@pytest.mark.parametrize(("language", "keys", "romanized"), PHONETIC_CASES)
def test_phonetic_filter_passes_each_language(language: str, keys: str, romanized: str) -> None:
    assert language in LANGUAGES
    assert match_keys(keys, romanized).passed, (language, keys, romanized)


def test_phonetic_filter_folds_diacritics() -> None:
    assert match_keys("m p c", "mujhe pānī chāhiye").passed
    assert match_keys("n n k", "nāku nīḷḷu kāvāli").passed
    assert match_keys("m p d", "mote pāṇi darkār").passed


def test_phonetic_filter_fallback_never_empties_candidates() -> None:
    survivors, fallback = filter_candidates(
        "x q z", [{"native_text": "నాకు నీళ్లు కావాలి", "romanized_text": "naaku neellu kaavaali"}]
    )
    assert fallback is True
    assert len(survivors) == 1


@pytest.mark.parametrize("language", sorted(EXPECTED_CODES) + ["hinglish", "tanglish"])
def test_prompt_describes_language_and_script(language: str) -> None:
    text = _format_user(ExpansionContext(keys="m p", language=language))
    assert text.startswith("Language: " + prompt_language_description(language))
    assert LANGUAGES[language].script in text


def test_stt_language_code_normalization() -> None:
    assert normalize_stt_language_code(None) == "unknown"
    assert normalize_stt_language_code("") == "unknown"
    assert normalize_stt_language_code("or-IN") == "od-IN"
    assert normalize_stt_language_code("OD-in") == "od-IN"
    assert normalize_stt_language_code("te-IN") == "te-IN"
    assert normalize_stt_language_code("punjabi") == "pa-IN"
    assert normalize_stt_language_code("klingon") == "unknown"


def _mock_pipeline(monkeypatch: pytest.MonkeyPatch, romanized: str, native: str) -> None:
    async def fake_generate(self, context):  # noqa: ANN001
        from app.providers.base import GeneratedCandidate

        return [
            GeneratedCandidate(native_text=native, romanized_text=romanized, english_gloss="x"),
            GeneratedCandidate(native_text=native + " ", romanized_text=romanized + " ippudu", english_gloss="y"),
        ]

    async def fake_rerank(context, candidates, settings=None, client=None):  # noqa: ANN001
        from app.prism_reranker import RerankResult

        for item in candidates:
            item["confidence"] = 0.5
        return RerankResult(candidates=candidates, reranker="prism")

    monkeypatch.setattr(
        "app.providers.sarvam_105b.HostedSarvam105BProvider.generate_candidates", fake_generate
    )
    monkeypatch.setattr("app.main.rerank_candidates", fake_rerank)


@pytest.mark.parametrize(("language", "keys", "romanized"), PHONETIC_CASES)
def test_expand_accepts_each_language(
    monkeypatch: pytest.MonkeyPatch, language: str, keys: str, romanized: str
) -> None:
    _mock_pipeline(monkeypatch, romanized, "native")
    from app.main import app

    response = TestClient(app).post("/api/expand", json={"keys": keys, "language": language})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["candidates"]
    assert body["filter_fallback"] is False


def test_expand_rejects_unknown_language() -> None:
    from app.main import app

    response = TestClient(app).post("/api/expand", json={"keys": "m p", "language": "klingon"})
    assert response.status_code == 422


@pytest.mark.parametrize("language", sorted(EXPECTED_CODES) + ["hinglish", "tanglish"])
def test_tts_uses_language_code(monkeypatch: pytest.MonkeyPatch, language: str) -> None:
    captured: dict = {}

    class FakeConvert:
        async def convert(self, **kwargs):  # noqa: ANN003
            captured.update(kwargs)

            class R:
                audios = ["AAAA"]

            return R()

    class FakeClient:
        def __init__(self, **kwargs):  # noqa: ANN003
            self.text_to_speech = FakeConvert()

    monkeypatch.setenv("SARVAM_API_KEY", "test-key")
    monkeypatch.setattr("app.tts.AsyncSarvamAI", FakeClient)
    from app.main import app

    response = TestClient(app).post("/api/tts", json={"text": "hello", "language": language})
    assert response.status_code == 200, response.text
    expected = "hi-IN" if language == "hinglish" else "ta-IN" if language == "tanglish" else EXPECTED_CODES[language]
    assert captured["language_code"] == expected
    assert response.json()["language_code"] == expected
