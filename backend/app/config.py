"""Runtime configuration loaded from environment variables.

Secrets are read from the environment only. Nothing here logs or returns key values.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parents[1]
_REPO_DIR = _BACKEND_DIR.parent

# Repo-root .env first, then backend/.env. Existing process env wins.
load_dotenv(_REPO_DIR / ".env", override=False)
load_dotenv(_BACKEND_DIR / ".env", override=False)


def _truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


def _split_origins(raw: str) -> list[str]:
    return [part.strip() for part in raw.split(",") if part.strip()]


@dataclass(frozen=True)
class Settings:
    sarvam_api_key: str
    sarvam_tts_model: str
    sarvam_tts_speaker: str
    expansion_provider: str
    cors_origins: list[str]
    demo_mode: bool
    sarvam_base_url: str

    @property
    def api_key_configured(self) -> bool:
        return bool(self.sarvam_api_key.strip())


def get_settings() -> Settings:
    return Settings(
        sarvam_api_key=os.getenv("SARVAM_API_KEY", "").strip(),
        sarvam_tts_model=os.getenv("SARVAM_TTS_MODEL", "bulbul:v2").strip() or "bulbul:v2",
        sarvam_tts_speaker=os.getenv("SARVAM_TTS_SPEAKER", "").strip(),
        expansion_provider=os.getenv("SARVAM_EXPANSION_PROVIDER", "hosted_105b").strip()
        or "hosted_105b",
        cors_origins=_split_origins(
            os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        ),
        demo_mode=_truthy(os.getenv("DEMO_MODE")),
        sarvam_base_url=os.getenv("SARVAM_BASE_URL", "https://api.sarvam.ai").rstrip("/"),
    )
