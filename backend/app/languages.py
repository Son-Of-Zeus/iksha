"""Supported Iksha languages and their Sarvam BCP-47 codes.

The 10 Indian languages below plus English are the languages Sarvam TTS
accepts (see sarvamai.types.TextToSpeechLanguage). Saaras STT accepts the
same codes. Sarvam spells Odia as "od-IN" (not the ISO "or-IN").
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

LanguageMode = Literal[
    "hindi",
    "hinglish",
    "tamil",
    "tanglish",
    "telugu",
    "kannada",
    "malayalam",
    "bengali",
    "marathi",
    "gujarati",
    "punjabi",
    "odia",
    "english",
]


@dataclass(frozen=True)
class LanguageInfo:
    mode: str
    label: str
    native_name: str
    code: str
    script: str
    code_mixed: str = ""
    base_language: str = ""


LANGUAGES: dict[str, LanguageInfo] = {
    info.mode: info
    for info in (
        LanguageInfo("hindi", "Hindi", "हिन्दी", "hi-IN", "Devanagari", "Hinglish"),
        LanguageInfo("hinglish", "Hinglish", "हिंग्लिश", "hi-IN", "Devanagari", "Hinglish", "hindi"),
        LanguageInfo("tamil", "Tamil", "தமிழ்", "ta-IN", "Tamil", "Tanglish"),
        LanguageInfo("tanglish", "Tanglish", "தங்கிலிஷ்", "ta-IN", "Tamil", "Tanglish", "tamil"),
        LanguageInfo("telugu", "Telugu", "తెలుగు", "te-IN", "Telugu", "Tenglish"),
        LanguageInfo("kannada", "Kannada", "ಕನ್ನಡ", "kn-IN", "Kannada", "Kanglish"),
        LanguageInfo("malayalam", "Malayalam", "മലയാളം", "ml-IN", "Malayalam", "Manglish"),
        LanguageInfo("bengali", "Bengali", "বাংলা", "bn-IN", "Bengali", "Bonglish"),
        LanguageInfo("marathi", "Marathi", "मराठी", "mr-IN", "Devanagari", "Minglish"),
        LanguageInfo("gujarati", "Gujarati", "ગુજરાતી", "gu-IN", "Gujarati", "Gujlish"),
        LanguageInfo("punjabi", "Punjabi", "ਪੰਜਾਬੀ", "pa-IN", "Gurmukhi", "Punglish"),
        LanguageInfo("odia", "Odia", "ଓଡ଼ିଆ", "od-IN", "Odia", "Odia mixed with English"),
        LanguageInfo("english", "English", "English", "en-IN", "Latin"),
    )
}

LANGUAGE_TO_TTS: dict[str, str] = {mode: info.code for mode, info in LANGUAGES.items()}

# Indian-language BCP-47 codes (English excluded), for counting/validation.
INDIAN_LANGUAGE_CODES: frozenset[str] = frozenset(
    info.code for info in LANGUAGES.values() if info.code != "en-IN"
)

_CODE_ALIASES = {"or-IN": "od-IN"}
_SUPPORTED_CODES = frozenset(LANGUAGE_TO_TTS.values())


def language_code_for(language: str) -> str:
    return LANGUAGE_TO_TTS.get(language, "en-IN")


def normalize_stt_language_code(value: str | None) -> str:
    """Map an optional STT language hint to a Sarvam code.

    Accepts BCP-47 codes (including the ISO alias "or-IN" for Odia) or Iksha
    language mode names. Missing or unrecognised values fall back to "unknown"
    so Saaras auto-detects the partner's language.
    """
    if not value or not value.strip():
        return "unknown"
    raw = value.strip()
    lowered = raw.lower()
    if lowered in LANGUAGES:
        return LANGUAGES[lowered].code
    if lowered == "unknown":
        return "unknown"
    parts = raw.replace("_", "-").split("-")
    code = parts[0].lower() + ("-" + parts[1].upper() if len(parts) > 1 else "")
    code = _CODE_ALIASES.get(code, code)
    return code if code in _SUPPORTED_CODES else "unknown"


def prompt_language_description(language: str) -> str:
    """Human-readable language + script line for the expansion prompt."""
    info = LANGUAGES.get(language)
    if info is None:
        return language
    if info.mode == "english":
        return "english (Latin script)"
    if info.base_language:
        return (
            f"{info.mode} (code-mixed {info.base_language.title()} and English; "
            f"write {info.base_language.title()} words in {info.script} script and keep "
            f"English words in Latin script)"
        )
    mixed = f"; may mix common English words, {info.code_mixed} style" if info.code_mixed else ""
    return f"{info.mode} ({info.script} script{mixed})"
