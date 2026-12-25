"""Pydantic schemas for Iksha API routes."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

LanguageMode = Literal["hindi", "tamil", "english", "hinglish", "tanglish"]

LANGUAGE_TO_TTS: dict[str, str] = {
    "hindi": "hi-IN",
    "hinglish": "hi-IN",
    "tamil": "ta-IN",
    "tanglish": "ta-IN",
    "english": "en-IN",
}


class HealthResponse(BaseModel):
    status: str
    api_key_configured: bool
    demo_mode: bool
    expansion_provider: str
    tts_configured: bool
    message: str


class SttResponse(BaseModel):
    transcript: str
    language_code: str | None = None
    language_probability: float | None = None


class ExpandRequest(BaseModel):
    keys: str = Field(..., min_length=1, description="Space-separated initials and optional spelled hint words")
    partner: str = ""
    already_said: list[str] = Field(default_factory=list)
    vocabulary: list[str] = Field(default_factory=list)
    language: LanguageMode = "hindi"


class Candidate(BaseModel):
    native_text: str
    romanized_text: str
    english_gloss: str = ""
    confidence: float | None = None
    filter_score: float | None = None


class ExpandResponse(BaseModel):
    candidates: list[Candidate]
    provider: str
    reranker: Literal["prism", "generator_order", "skipped"]
    reranker_fallback: bool = False
    filter_fallback: bool = False
    demo: bool = False


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    language: LanguageMode = "hindi"
    pace: float = Field(default=1.0, ge=0.5, le=2.0)


class TtsResponse(BaseModel):
    audio_base64: str
    mime_type: str
    language_code: str
