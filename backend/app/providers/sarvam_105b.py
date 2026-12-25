"""Hosted sarvam-105b-conversations expansion provider.

Calls POST https://api.sarvam.ai/v2/chat/completions through the official
sarvamai SDK (AsyncSarvamAI.chat.completions_v2). The conversations model
always runs with reasoning off.
"""

from __future__ import annotations

import json
import re
from typing import Any

from sarvamai import AsyncSarvamAI

from ..config import Settings, get_settings
from ..errors import ConfigError, UpstreamError
from .base import ExpansionContext, ExpansionProvider, GeneratedCandidate

MODEL = "sarvam-105b-conversations"
_FENCE = chr(96) * 3

SYSTEM_PROMPT = """You expand eye-gaze abbreviation keys into full spoken sentences for an AAC communicator.

The user can only gaze-type a compact romanized sequence. Rules for Keys:
- A single letter is the first letter of one word (phonetic/romanized).
- A longer group is a fully spelled hint word the user typed after a miss.
- Keys are space-separated, for example: m p c   or   m paani c   or   e t v

Return ONLY a JSON object with this shape:
{"candidates":[{"native_text":"...","romanized_text":"...","english_gloss":"..."}]}

Produce 8 to 10 diverse, natural candidates that fit the conversation.
- native_text: the sentence in the script the user would want spoken.
  Hindi and Hinglish: Devanagari (Hinglish may mix common English words in Latin script).
  Tamil and Tanglish: Tamil script (Tanglish may mix common English words in Latin script).
  English: Latin script.
- romanized_text: the same sentence in lowercase Latin romanization, words separated by spaces.
- english_gloss: short English meaning.

Use Partner, Already said, Vocabulary, and Language.
Prefer personal vocabulary words when they fit the keys.
Keep sentences short, speakable, and appropriate for talking with family, caregivers, or staff.
Do not add explanations outside the JSON.
"""

FEW_SHOTS: list[tuple[str, str]] = [
    (
        """Language: hindi
Partner: Kya chahiye?
Already said: (none)
Vocabulary: Amma, paani
Keys: m p c""",
        """{"candidates":[
{"native_text":"मुझे पानी चाहिए","romanized_text":"mujhe paani chahiye","english_gloss":"I want water"},
{"native_text":"मुझे पानी दो","romanized_text":"mujhe paani do","english_gloss":"Give me water"},
{"native_text":"मुझे फल चाहिए","romanized_text":"mujhe phal chahiye","english_gloss":"I want fruit"}
]}""",
    ),
    (
        """Language: tamil
Partner: Enna venum?
Already said: (none)
Vocabulary: Amma
Keys: e t v""",
        """{"candidates":[
{"native_text":"எனக்கு தண்ணீர் வேண்டும்","romanized_text":"enakku thanneer vendum","english_gloss":"I want water"},
{"native_text":"எனக்கு தேநீர் வேண்டும்","romanized_text":"enakku theneer vendum","english_gloss":"I want tea"},
{"native_text":"எனக்கு தண்ணி வேணும்","romanized_text":"enakku thanni venum","english_gloss":"I need water"}
]}""",
    ),
    (
        """Language: english
Partner: What would you like?
Already said: (none)
Vocabulary: (none)
Keys: j a l c t a""",
        """{"candidates":[
{"native_text":"Just a little coffee, thanks a lot","romanized_text":"just a little coffee thanks a lot","english_gloss":"Just a little coffee, thanks a lot"},
{"native_text":"Just a little cold tea, and thanks","romanized_text":"just a little cold tea and thanks","english_gloss":"Just a little cold tea, and thanks"}
]}""",
    ),
    (
        """Language: hinglish
Partner: Kuch aur?
Already said: mujhe paani chahiye
Vocabulary: mummy
Keys: m mummy ko b""",
        """{"candidates":[
{"native_text":"मुझे mummy को बुलाना है","romanized_text":"mujhe mummy ko bulana hai","english_gloss":"I want to call mummy"},
{"native_text":"मैं mummy को बताना चाहता हूँ","romanized_text":"main mummy ko batana chahta hoon","english_gloss":"I want to tell mummy"}
]}""",
    ),
    (
        """Language: tanglish
Partner: Saptiya?
Already said: (none)
Vocabulary: Amma
Keys: e t v""",
        """{"candidates":[
{"native_text":"எனக்கு தண்ணீர் வேண்டும்","romanized_text":"enakku thanneer vendum","english_gloss":"I want water"},
{"native_text":"எனக்கு tea வேண்டும்","romanized_text":"enakku tea vendum","english_gloss":"I want tea"}
]}""",
    ),
]


def _format_user(context: ExpansionContext) -> str:
    already = " | ".join(s.strip() for s in context.already_said if s.strip()) or "(none)"
    vocab = ", ".join(v.strip() for v in context.vocabulary if v.strip()) or "(none)"
    partner = context.partner.strip() or "(none)"
    return (
        f"Language: {context.language}\n"
        f"Partner: {partner}\n"
        f"Already said: {already}\n"
        f"Vocabulary: {vocab}\n"
        f"Keys: {context.keys.strip()}"
    )


def _extract_json(text: str) -> Any:
    cleaned = text.strip()
    if cleaned.startswith(_FENCE):
        cleaned = re.sub(r"^" + _FENCE + r"(?:json)?", "", cleaned).strip()
        cleaned = re.sub(_FENCE + r"$", "", cleaned).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            raise
        return json.loads(match.group(0))


def parse_candidates(text: str) -> list[GeneratedCandidate]:
    payload = _extract_json(text)
    rows: list[Any]
    if isinstance(payload, dict):
        rows = payload.get("candidates") or payload.get("sentences") or []
    elif isinstance(payload, list):
        rows = payload
    else:
        rows = []

    out: list[GeneratedCandidate] = []
    seen: set[str] = set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        native = str(row.get("native_text") or row.get("native") or "").strip()
        roman = str(row.get("romanized_text") or row.get("romanized") or "").strip()
        gloss = str(row.get("english_gloss") or row.get("english") or "").strip()
        if not native and not roman:
            continue
        if not native:
            native = roman
        if not roman:
            roman = native
        key = native.casefold()
        if key in seen:
            continue
        seen.add(key)
        out.append(GeneratedCandidate(native_text=native, romanized_text=roman, english_gloss=gloss))
    return out


def demo_candidates(context: ExpansionContext) -> list[GeneratedCandidate]:
    """Deterministic offline candidates used only when DEMO_MODE=true and no API key is set."""
    language = context.language
    bank: dict[str, list[GeneratedCandidate]] = {
        "hindi": [
            GeneratedCandidate("मुझे पानी चाहिए", "mujhe paani chahiye", "I want water"),
            GeneratedCandidate("मुझे पानी दो", "mujhe paani do", "Give me water"),
            GeneratedCandidate("मुझे फल चाहिए", "mujhe phal chahiye", "I want fruit"),
            GeneratedCandidate("मैं पानी चाहती हूँ", "main paani chahti hoon", "I want water"),
            GeneratedCandidate("मुझे मदद चाहिए", "mujhe madad chahiye", "I need help"),
        ],
        "hinglish": [
            GeneratedCandidate("मुझे पानी चाहिए", "mujhe paani chahiye", "I want water"),
            GeneratedCandidate("मुझे water चाहिए", "mujhe water chahiye", "I want water"),
            GeneratedCandidate("मुझे help चाहिए", "mujhe help chahiye", "I need help"),
        ],
        "tamil": [
            GeneratedCandidate("எனக்கு தண்ணீர் வேண்டும்", "enakku thanneer vendum", "I want water"),
            GeneratedCandidate("எனக்கு தேநீர் வேண்டும்", "enakku theneer vendum", "I want tea"),
            GeneratedCandidate("எனக்கு தண்ணி வேணும்", "enakku thanni venum", "I need water"),
            GeneratedCandidate("எனக்கு உதவி வேண்டும்", "enakku udhavi vendum", "I need help"),
        ],
        "tanglish": [
            GeneratedCandidate("எனக்கு தண்ணீர் வேண்டும்", "enakku thanneer vendum", "I want water"),
            GeneratedCandidate("எனக்கு tea வேண்டும்", "enakku tea vendum", "I want tea"),
            GeneratedCandidate("எனக்கு help வேண்டும்", "enakku help vendum", "I need help"),
        ],
        "english": [
            GeneratedCandidate("Just a little coffee, thanks a lot", "just a little coffee thanks a lot", "Just a little coffee, thanks a lot"),
            GeneratedCandidate("I want water please", "i want water please", "I want water please"),
            GeneratedCandidate("Can you help me", "can you help me", "Can you help me"),
            GeneratedCandidate("Please wait a moment", "please wait a moment", "Please wait a moment"),
        ],
    }
    return list(bank.get(language, bank["english"]))


class HostedSarvam105BProvider(ExpansionProvider):
    name = "hosted_105b"

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    async def generate_candidates(self, context: ExpansionContext) -> list[GeneratedCandidate]:
        settings = self.settings
        if not settings.api_key_configured:
            if settings.demo_mode:
                return demo_candidates(context)
            raise ConfigError(
                "SARVAM_API_KEY is not configured. Add it to .env, or set DEMO_MODE=true for offline demo candidates."
            )

        messages: list[dict[str, str]] = [{"role": "system", "content": SYSTEM_PROMPT}]
        for user, assistant in FEW_SHOTS:
            messages.append({"role": "user", "content": user})
            messages.append({"role": "assistant", "content": assistant})
        messages.append({"role": "user", "content": _format_user(context)})

        client = AsyncSarvamAI(api_subscription_key=settings.sarvam_api_key)
        try:
            response = await client.chat.completions_v2(
                model=MODEL,
                messages=messages,
                temperature=0.6,
                # Conversations model is reasoning-off only. "none" is an allowed effort value.
                reasoning_effort="none",
                max_tokens=1800,
                response_format={"type": "json_object"},
            )
        except Exception as exc:  # noqa: BLE001 - surface a safe upstream error
            raise UpstreamError(f"Expansion model request failed: {exc.__class__.__name__}") from exc

        try:
            content = response.choices[0].message.content or ""
        except (AttributeError, IndexError) as exc:
            raise UpstreamError("Expansion model returned an empty response") from exc

        try:
            candidates = parse_candidates(content)
        except json.JSONDecodeError as exc:
            raise UpstreamError("Expansion model returned invalid JSON") from exc

        if not candidates:
            raise UpstreamError("Expansion model returned no candidates")
        return candidates[:10]
