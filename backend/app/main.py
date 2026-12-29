"""Iksha FastAPI application."""

from __future__ import annotations

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .errors import ConfigError, UpstreamError
from .languages import LanguageMode, language_code_for, normalize_stt_language_code
from .translation import translate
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
from .realtime import stream_stt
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
    else:
        message = "SARVAM_API_KEY is missing. Set it in .env before calling Sarvam APIs."
    return HealthResponse(
        status="ok",
        api_key_configured=current.api_key_configured,
        expansion_provider=current.expansion_provider,
        tts_configured=bool(current.sarvam_tts_model),
        message=message,
    )


app.add_api_websocket_route("/api/stt/live", stream_stt)


@app.post("/api/stt", response_model=SttResponse)
async def stt(
    file: UploadFile = File(...),
    display_language: LanguageMode | None = Form(default=None),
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
        if display_language and result.transcript.strip():
            source = normalize_stt_language_code(result.language_code)
            if source == "unknown":
                raise UpstreamError("Could not identify a supported language. Record again.", 422)
            result.language_code = source
            result.transcript = await translate(result.transcript, source, language_code_for(display_language))
        return result
    except (ConfigError, UpstreamError) as exc:
        _raise(exc)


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
    try:
        ranked = await rerank_candidates(context, survivors, settings=current)
    except (ConfigError, UpstreamError) as exc:
        _raise(exc)

    candidates = [
        Candidate(
            native_text=item["native_text"],
            romanized_text=item["romanized_text"],
            english_gloss=str(item.get("english_gloss") or ""),
            confidence=item.get("confidence"),
            filter_score=item.get("filter_score"),
        )
        for item in ranked.candidates[:3]
    ]
    return ExpandResponse(
        candidates=candidates,
        provider=provider.name,
        reranker=ranked.reranker,
        filter_fallback=filter_fallback,
    )


@app.post("/api/tts", response_model=TtsResponse)
async def tts(payload: TtsRequest) -> TtsResponse:
    try:
        target = payload.target_language or payload.language
        text = await translate(payload.text, language_code_for(payload.language), language_code_for(target))
        result = await synthesize_speech(text, target, payload.pace)
    except (ConfigError, UpstreamError) as exc:
        _raise(exc)
    return TtsResponse(**result)
