from email import policy
from email.parser import BytesParser

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.mark.parametrize(
    ("upstream_status", "payload", "expected_status"),
    [
        (200, {"transcript": "", "language_code": None, "request_id": "req-1"}, 200),
        (400, {"error": {"message": "Invalid file type"}}, 400),
        (400, {"detail": "Unsupported model"}, 400),
        (200, {"request_id": "req-1"}, 502),
    ],
)
def test_stt_multipart_contract(monkeypatch, upstream_status, payload, expected_status):
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")
    monkeypatch.setenv("SARVAM_BASE_URL", "https://sarvam.example")
    async_client = httpx.AsyncClient

    def sarvam(request: httpx.Request) -> httpx.Response:
        assert request.url == "https://sarvam.example/speech-to-text"
        assert request.headers["api-subscription-key"] == "test-key"
        content_type = request.headers["content-type"].encode()
        message = BytesParser(policy=policy.default).parsebytes(
            b"Content-Type: " + content_type + b"\r\n\r\n" + request.content
        )
        fields = {
            part.get_param("name", header="content-disposition"): part
            for part in message.iter_parts()
        }
        assert set(fields) == {"model", "mode", "language_code", "file"}
        assert fields["model"].get_content() == "saaras:v4"
        assert fields["mode"].get_content() == "transcribe"
        assert fields["language_code"].get_content() == "unknown"
        assert fields["file"].get_content_type() == "audio/webm"
        assert fields["file"].get_filename() == "clip.webm"
        assert fields["file"].get_content() == b"audio"
        return httpx.Response(upstream_status, json=payload)

    monkeypatch.setattr(
        "app.stt.httpx.AsyncClient",
        lambda **kwargs: async_client(transport=httpx.MockTransport(sarvam), **kwargs),
    )
    response = TestClient(app).post(
        "/api/stt", files={"file": ("clip.webm", b"audio", "audio/webm;codecs=opus")}
    )
    assert response.status_code == expected_status
    if expected_status == 200:
        assert response.json() == {**payload, "language_probability": None}
    elif expected_status == 400:
        message = payload["error"]["message"] if "error" in payload else payload["detail"]
        assert message in response.json()["detail"]
    else:
        assert "invalid transcription response" in response.json()["detail"]
