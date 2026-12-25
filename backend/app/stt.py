"""Saaras REST transcription for the partner's push-to-listen clip."""

from __future__ import annotations

import httpx
from pydantic import ValidationError

from .config import Settings, get_settings
from .errors import ConfigError, UpstreamError
from .languages import normalize_stt_language_code
from .models import SttResponse

STT_MODEL = "saaras:v4"


def _rejected_request(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        body = None
    if isinstance(body, dict):
        error = body.get("error")
        message = error.get("message") if isinstance(error, dict) else body.get("detail")
        if isinstance(message, str) and message.strip():
            return f"Sarvam rejected the transcription request: {message}"
    return "Sarvam rejected the transcription request. Check the audio format and duration."


async def transcribe_audio(
    audio: bytes,
    filename: str,
    content_type: str | None = None,
    language_code: str | None = None,
    settings: Settings | None = None,
) -> SttResponse:
    settings = settings or get_settings()
    if not audio:
        raise UpstreamError("Audio upload was empty", status_code=400)

    if not settings.api_key_configured:
        raise ConfigError("SARVAM_API_KEY is not configured. Add it to .env.")

    fields = {
        "model": STT_MODEL,
        "mode": "transcribe",
        "language_code": normalize_stt_language_code(language_code),
    }
    # MediaRecorder may include a codecs parameter. Let Sarvam detect the codec.
    mime_type = (content_type or "").partition(";")[0].strip().lower() or None
    files = {"file": (filename or "partner.webm", audio, mime_type)}

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{settings.sarvam_base_url}/speech-to-text",
                headers={"api-subscription-key": settings.sarvam_api_key},
                data=fields,
                files=files,
            )
    except httpx.TimeoutException as exc:
        raise UpstreamError("Sarvam transcription timed out. Try again.", status_code=504) from exc
    except httpx.RequestError as exc:
        raise UpstreamError("Could not reach Sarvam for transcription. Try again.") from exc

    if response.status_code in {400, 422}:
        raise UpstreamError(_rejected_request(response), status_code=response.status_code)
    if response.status_code in {401, 403}:
        raise ConfigError("Sarvam denied access to transcription. Check the server's SARVAM_API_KEY.")
    if response.status_code == 402:
        raise UpstreamError("Sarvam transcription requires available credits.", status_code=402)
    if response.status_code == 429:
        raise UpstreamError("Sarvam transcription rate limit reached. Wait and try again.", status_code=429)
    if response.status_code == 503:
        raise UpstreamError("Sarvam transcription is temporarily unavailable. Try again.", status_code=503)
    if not response.is_success:
        raise UpstreamError(f"Sarvam transcription failed (upstream HTTP {response.status_code}).")

    try:
        return SttResponse.model_validate_json(response.content)
    except ValidationError as exc:
        raise UpstreamError("Sarvam returned an invalid transcription response.") from exc
