"""Relay one push-to-talk turn to Sarvam without exposing the subscription key."""

import asyncio
import json
from urllib.parse import urlsplit

from fastapi import WebSocket, WebSocketDisconnect
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

from .config import get_settings
from .errors import ConfigError, UpstreamError
from .languages import LanguageMode, language_code_for, normalize_stt_language_code
from .translation import translate


async def _send_audio(client, upstream):
    await upstream.send('{"event":"speech_start"}')
    remaining = 30 * 16000 * 2  # mono linear16, at most 30 seconds
    while True:
        message = await client.receive()
        if message["type"] == "websocket.disconnect":
            raise WebSocketDisconnect()
        if message.get("text") == "stop":
            await upstream.send('{"event":"speech_end"}')
            await upstream.send('{"event":"end"}')
            return
        audio = message.get("bytes")
        if not audio or len(audio) % 2 or len(audio) > remaining:
            raise ValueError("Invalid audio frame")
        remaining -= len(audio)
        await upstream.send(audio)


async def _read_transcripts(client, upstream):
    final = None
    async for raw in upstream:
        data = json.loads(raw)
        event = data["event"]
        if event in ("transcript.partial", "transcript.final"):
            text = data["text"].strip()
            language = normalize_stt_language_code(data.get("language"))
            await client.send_json({"preview": text, "language_code": language})
            if event == "transcript.final":
                final = (text, language)
        elif event == "session.end":
            if final is None:
                raise ValueError("Missing final transcript")
            return final
        elif event == "error":
            raise ValueError("Sarvam rejected stream")
    raise ValueError("Stream closed early")


async def _relay(client, upstream):
    # Manual endpointing gives us a single utterance, including pauses.
    sender = asyncio.create_task(_send_audio(client, upstream))
    reader = asyncio.create_task(_read_transcripts(client, upstream))
    try:
        _, result = await asyncio.gather(sender, reader)
        return result
    finally:
        sender.cancel()
        reader.cancel()
        await asyncio.gather(sender, reader, return_exceptions=True)


async def stream_stt(websocket: WebSocket, display_language: LanguageMode):
    settings = get_settings()
    origin = websocket.headers.get("origin")
    if origin and origin not in settings.cors_origins and urlsplit(origin).netloc != websocket.headers.get("host"):
        await websocket.close()
        return
    if not settings.api_key_configured:
        await websocket.close()
        return

    await websocket.accept()
    url = settings.sarvam_base_url.replace("https://", "wss://").replace("http://", "ws://")
    url += ("/speech-to-text-realtime/ws?model=saaras:v4&language_code=auto&mode=transcribe"
            "&endpointing=manual&encoding=linear16&sample_rate=16000&stream_type=fast")
    try:
        async with asyncio.timeout(42):
            async with connect(
                url, additional_headers={"api-subscription-key": settings.sarvam_api_key},
                open_timeout=6, close_timeout=1,
            ) as upstream:
                text, source = await _relay(websocket, upstream)
        if text and source == "unknown":
            raise ValueError("Unsupported language")
        if text:
            text = await translate(text, source, language_code_for(display_language))
        await websocket.send_json({"transcript": text, "language_code": source})
    except WebSocketDisconnect:
        return
    except (OSError, WebSocketException, ValueError, KeyError, ConfigError, UpstreamError):
        await websocket.close(code=1011)
        return
    await websocket.close()
