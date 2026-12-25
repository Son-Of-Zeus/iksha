"""Text-to-speech using Sarvam's TTS model selected by SARVAM_TTS_MODEL.

POST https://api.sarvam.ai/text-to-speech
Response JSON contains request_id and audios (base64). Default codec is WAV.
"""

from __future__ import annotations

from sarvamai import AsyncSarvamAI

from .config import Settings, get_settings
from .errors import ConfigError, UpstreamError
from .models import LANGUAGE_TO_TTS

def language_code_for(language: str) -> str:
    return LANGUAGE_TO_TTS.get(language, "en-IN")


async def synthesize_speech(
    text: str,
    language: str,
    pace: float = 1.0,
    settings: Settings | None = None,
) -> dict:
    settings = settings or get_settings()
    language_code = language_code_for(language)

    if not settings.api_key_configured:
        raise ConfigError("SARVAM_API_KEY is not configured. Add it to .env.")

    client = AsyncSarvamAI(api_subscription_key=settings.sarvam_api_key)
    kwargs: dict = {
        "text": text,
        "language_code": language_code,
        "model": settings.sarvam_tts_model,
        "pace": pace,
        "output_audio_codec": "wav",
    }
    if settings.sarvam_tts_speaker:
        kwargs["speaker"] = settings.sarvam_tts_speaker

    try:
        response = await client.text_to_speech.convert(**kwargs)
    except Exception as exc:  # noqa: BLE001
        raise UpstreamError(f"Text-to-speech request failed: {exc.__class__.__name__}") from exc

    audios = list(response.audios or [])
    if not audios:
        raise UpstreamError("Text-to-speech returned no audio")

    return {
        "audio_base64": audios[0],
        "mime_type": "audio/wav",
        "language_code": language_code,
    }
