import asyncio
import json
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app


class SarvamSocket:
    def __init__(self):
        self.events = asyncio.Queue()
        self.sent = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    async def send(self, frame):
        self.sent.append(frame)
        if isinstance(frame, bytes):
            self.events.put_nowait({"event": "transcript.partial", "text": "வண", "language": "ta-IN"})
        elif json.loads(frame)["event"] == "end":
            self.events.put_nowait({"event": "transcript.final", "text": "வணக்கம்", "language": "ta-IN"})
            self.events.put_nowait({"event": "session.end"})

    async def __aiter__(self):
        while True:
            yield json.dumps(await self.events.get())


@pytest.fixture
def upstream(monkeypatch):
    socket = SarvamSocket()
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")

    def connect(url, additional_headers, **kwargs):
        assert "/speech-to-text-realtime/ws?" in url and "endpointing=manual" in url
        assert additional_headers["api-subscription-key"] == "test-key"
        return socket

    monkeypatch.setattr("app.realtime.connect", connect)
    return socket


def test_live_turn_translates_only_after_stop(monkeypatch, upstream):
    translate = AsyncMock(return_value="नमस्ते")
    monkeypatch.setattr("app.realtime.translate", translate)
    with TestClient(app).websocket_connect("/api/stt/live?display_language=hindi") as ws:
        ws.send_bytes(b"\x00\x01")
        assert ws.receive_json() == {"preview": "வண", "language_code": "ta-IN"}
        translate.assert_not_awaited()
        ws.send_text("stop")
        assert ws.receive_json()["preview"] == "வணக்கம்"
        assert ws.receive_json() == {"transcript": "नमस्ते", "language_code": "ta-IN"}
    assert upstream.sent[1] == b"\x00\x01"
    assert [json.loads(x)["event"] for x in upstream.sent if isinstance(x, str)] == [
        "speech_start", "speech_end", "end"
    ]
    translate.assert_awaited_once_with("வணக்கம்", "ta-IN", "hi-IN")


def test_invalid_audio_closes_stream(upstream):
    with TestClient(app).websocket_connect("/api/stt/live?display_language=hindi") as ws:
        ws.send_bytes(b"x")
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
        assert exc.value.code == 1011
