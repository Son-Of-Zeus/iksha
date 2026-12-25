"""Saaras speech-to-text for the partner's push-to-listen clip.

POST https://api.sarvam.ai/speech-to-text (multipart/form-data)
file field name: file
model: saaras:v4
mode: transcribe
Auth: api-subscription-key
"""

from __future__ import annotations

from sarvamai import AsyncSarvamAI

from .config import Settings, get_settings
from .errors import ConfigError, UpstreamError

STT_MODEL = "saaras:v4"


async def transcribe_audio(
    audio: bytes,
    filename: str,
    content_type: str | None = None,
    language_code: str | None = None,
    settings: Settings | None = None,
) -> dict:
    settings = settings or get_settings()
    if not audio:
        raise UpstreamError("Audio upload was empty", status_code=400)

    if not settings.api_key_configured:
        if settings.demo_mode:
            return {
                "transcript": "What would you like?",
                "language_code": language_code or "en-IN",
                "language_probability": None,
            }
        raise ConfigError(
            "SARVAM_API_KEY is not configured. Add it to .env, or set DEMO_MODE=true for an offline demo transcript."
        )

    client = AsyncSarvamAI(api_subscription_key=settings.sarvam_api_key)
    kwargs: dict = {
        "file": (filename or "partner.webm", audio, content_type or "application/octet-stream"),
        "model": STT_MODEL,
        "mode": "transcribe",
    }
    if language_code:
        kwargs["language_code"] = language_code

    try:
        response = await client.speech_to_text.transcribe(**kwargs)
    except Exception as exc:  # noqa: BLE001
        raise UpstreamError(f"Speech-to-text request failed: {exc.__class__.__name__}") from exc

    return {
        "transcript": response.transcript or "",
        "language_code": response.language_code,
        "language_probability": getattr(response, "language_probability", None),
    }
