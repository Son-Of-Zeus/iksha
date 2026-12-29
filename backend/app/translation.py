"""Translate short conversation messages with Sarvam Translate."""

import httpx

from .config import get_settings
from .errors import ConfigError, UpstreamError


async def translate(text: str, source: str, target: str) -> str:
    if source == target:
        return text
    if len(text) > 1000:
        raise UpstreamError("Iksha can translate up to 1,000 characters. Use a shorter message.", 422)

    settings = get_settings()
    if not settings.api_key_configured:
        raise ConfigError("SARVAM_API_KEY is not configured. Add it to .env.")

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(
                f"{settings.sarvam_base_url}/translate",
                headers={"api-subscription-key": settings.sarvam_api_key},
                json={
                    "input": text,
                    "source_language_code": source,
                    "target_language_code": target,
                    "model": "sarvam-translate:v1",
                },
            )
            response.raise_for_status()
            result = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise UpstreamError("Sarvam translation failed. Try again.") from exc

    translated = result.get("translated_text") if isinstance(result, dict) else None
    if not isinstance(translated, str) or not translated.strip():
        raise UpstreamError("Sarvam returned no translation. Try again.")
    return translated.strip()
