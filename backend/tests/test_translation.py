import json
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import SttResponse


@pytest.fixture
def speech(monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")
    monkeypatch.setenv("SARVAM_BASE_URL", "https://sarvam.example")
    synthesize = AsyncMock(return_value={"audio_base64": "AAAA", "mime_type": "audio/wav", "language_code": "ta-IN"})
    monkeypatch.setattr("app.main.synthesize_speech", synthesize)
    return synthesize


def mock_translation(monkeypatch, handler):
    client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.translation.httpx.AsyncClient",
        lambda **kwargs: client(transport=httpx.MockTransport(handler), **kwargs),
    )


def test_tamil_partner_hindi_user(monkeypatch, speech):
    monkeypatch.setattr("app.main.transcribe_audio", AsyncMock(
        return_value=SttResponse(transcript="தண்ணீர் வேண்டுமா?", language_code="ta-IN")
    ))
    messages = iter([
        ("தண்ணீர் வேண்டுமா?", "ta-IN", "hi-IN", "पानी चाहिए?"),
        ("हाँ", "hi-IN", "ta-IN", "ஆம்"),
    ])

    def handler(request):
        original, source, target, translation = next(messages)
        assert request.url == "https://sarvam.example/translate"
        assert request.headers["api-subscription-key"] == "test-key"
        assert json.loads(request.content) == {
            "input": original, "model": "sarvam-translate:v1",
            "source_language_code": source, "target_language_code": target,
        }
        return httpx.Response(200, json={"translated_text": translation})

    mock_translation(monkeypatch, handler)
    client = TestClient(app)
    heard = client.post("/api/stt", files={"file": b"audio"}, data={"display_language": "hindi"})
    assert heard.json()["transcript"] == "पानी चाहिए?"
    assert heard.json()["language_code"] == "ta-IN"
    spoken = client.post("/api/tts", json={"text": "हाँ", "language": "hindi", "target_language": "tamil"})
    assert spoken.status_code == 200
    speech.assert_awaited_once_with("ஆம்", "tamil", 1.0)


def test_shared_language_code_skips_translation(monkeypatch, speech):
    mock_translation(monkeypatch, lambda _: pytest.fail("unexpected translation"))
    response = TestClient(app).post("/api/tts", json={
        "text": "நன்றி", "language": "tanglish", "target_language": "tamil",
    })
    assert response.status_code == 200
    speech.assert_awaited_once_with("நன்றி", "tamil", 1.0)


@pytest.mark.parametrize("status", [200, 503])
def test_translation_failure_stops_speech(monkeypatch, speech, status):
    mock_translation(monkeypatch, lambda _: httpx.Response(status, json={"translated_text": " "}))
    response = TestClient(app).post("/api/tts", json={"text": "हाँ", "target_language": "tamil"})
    assert response.status_code == 502
    speech.assert_not_awaited()


def test_unknown_language_stops_translation(monkeypatch):
    monkeypatch.setattr("app.main.transcribe_audio", AsyncMock(
        return_value=SttResponse(transcript="hello", language_code=None)
    ))
    response = TestClient(app).post("/api/stt", files={"file": b"audio"}, data={"display_language": "hindi"})
    assert response.status_code == 422
