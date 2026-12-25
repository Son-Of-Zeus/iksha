"""Iksha FastAPI application."""

from __future__ import annotations

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .errors import ConfigError, UpstreamError
from .models import (
    Candidate,
    ExpandRequest,
    ExpandResponse,
    HealthResponse,
    SttResponse,
    TtsRequest,
    TtsResponse,
)
from .phonetic import filter_candidates
from .prism_reranker import rerank_candidates
from .providers.base import ExpansionContext, ExpansionProvider
from .providers.sarvam_105b import HostedSarvam105BProvider
from .stt import transcribe_audio
from .tts import synthesize_speech

settings = get_settings()

app = FastAPI(title="Iksha", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins or ["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_expansion_provider() -> ExpansionProvider:
    current = get_settings()
    name = current.expansion_provider
    if name in {"hosted_105b", "sarvam-105b-conversations", ""}:
        return HostedSarvam105BProvider(current)
    raise ConfigError(
        f"Unknown SARVAM_EXPANSION_PROVIDER '{name}'. Supported value: hosted_105b.",
        status_code=503,
    )


def _raise(exc: ConfigError | UpstreamError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.get("/api/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    current = get_settings()
    if current.api_key_configured:
        message = "Sarvam API key is configured."
    elif current.demo_mode:
        message = "DEMO_MODE is on and SARVAM_API_KEY is missing. Offline demo responses are enabled."
    else:
        message = "SARVAM_API_KEY is missing. Set it in .env before calling Sarvam APIs."
    return HealthResponse(
        status="ok",
        api_key_configured=current.api_key_configured,
        demo_mode=current.demo_mode,
        expansion_provider=current.expansion_provider,
        tts_configured=bool(current.sarvam_tts_model),
        message=message,
    )


@app.post("/api/stt", response_model=SttResponse)
async def stt(
    file: UploadFile = File(...),
    language_code: str | None = Form(default=None),
) -> SttResponse:
    audio = await file.read()
    try:
        result = await transcribe_audio(
            audio=audio,
            filename=file.filename or "partner.webm",
            content_type=file.content_type,
            language_code=language_code or None,
        )
    except (ConfigError, UpstreamError) as exc:
        _raise(exc)
    return SttResponse(**result)


@app.post("/api/expand", response_model=ExpandResponse)
async def expand(payload: ExpandRequest) -> ExpandResponse:
    current = get_settings()
    context = ExpansionContext(
        keys=payload.keys.strip(),
        partner=payload.partner.strip(),
        already_said=[item.strip() for item in payload.already_said if item.strip()],
        vocabulary=[item.strip() for item in payload.vocabulary if item.strip()],
        language=payload.language,
    )
    try:
        provider = get_expansion_provider()
        generated = await provider.generate_candidates(context)
    except (ConfigError, UpstreamError) as exc:
        _raise(exc)

    raw = [
        {
            "native_text": item.native_text,
            "romanized_text": item.romanized_text,
            "english_gloss": item.english_gloss,
        }
        for item in generated
    ]
    survivors, filter_fallback = filter_candidates(context.keys, raw)
    ranked = await rerank_candidates(context, survivors, settings=current)

    candidates = [
        Candidate(
            native_text=str(item.get("native_text") or ""),
            romanized_text=str(item.get("romanized_text") or ""),
            english_gloss=str(item.get("english_gloss") or ""),
            confidence=item.get("confidence"),
            filter_score=item.get("filter_score"),
        )
        for item in ranked.candidates[:3]
    ]
    demo = (not current.api_key_configured) and current.demo_mode
    return ExpandResponse(
        candidates=candidates,
        provider=provider.name,
        reranker=ranked.reranker,  # type: ignore[arg-type]
        reranker_fallback=ranked.reranker_fallback,
        filter_fallback=filter_fallback,
        demo=demo,
    )


@app.post("/api/tts", response_model=TtsResponse)
async def tts(payload: TtsRequest) -> TtsResponse:
    try:
        result = await synthesize_speech(payload.text, payload.language, payload.pace)
    except (ConfigError, UpstreamError) as exc:
        _raise(exc)
    return TtsResponse(**result)
