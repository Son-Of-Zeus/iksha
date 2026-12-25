"""Indic phonetic key filter for abbreviation expansion.

Gaze typing produces romanized initials (m p c) and, after a miss, optional
spelled-out hint words (m paani c). Indian romanization is fuzzy, so letters
are folded into phonetic classes before matching:

- t/th/d/dh
- k/kh/g/gh
- p/ph/b/bh
- v/w
- s/sh/z
- c/ch
- j/jh
- a/aa/u
- e/ee/i/y
- o/oo
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from difflib import SequenceMatcher

_WORD_RE = re.compile(r"[A-Za-z]+")

# Romanizations of Indian languages sometimes carry diacritics (paani vs pānī,
# ā/ī/ū, ṭ/ḍ/ṇ/ś/ṣ). Fold them to plain ASCII before tokenizing so every
# language is matched the same way.
_SPECIAL_FOLD = str.maketrans({
    "ḷ": "l", "ḻ": "l", "ṛ": "r", "ṅ": "n", "ñ": "n", "ṇ": "n", "ṉ": "n",
    "ṭ": "t", "ḍ": "d", "ś": "sh", "ṣ": "sh", "ḥ": "h", "ṁ": "m", "ṃ": "m",
})


def fold_romanization(text: str) -> str:
    lowered = (text or "").lower().translate(_SPECIAL_FOLD)
    decomposed = unicodedata.normalize("NFKD", lowered)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))

# Longer sequences first so digraphs win over single letters.
_DIGRAPHS: tuple[tuple[str, str], ...] = (
    ("th", "T"),
    ("dh", "T"),
    ("kh", "K"),
    ("gh", "K"),
    ("ph", "P"),
    ("bh", "P"),
    ("sh", "S"),
    ("ch", "C"),
    ("jh", "J"),
    ("aa", "A"),
    ("ee", "E"),
    ("oo", "O"),
)

_SINGLES: dict[str, str] = {
    "t": "T",
    "d": "T",
    "k": "K",
    "g": "K",
    "q": "K",
    "p": "P",
    "b": "P",
    "f": "P",
    "v": "V",
    "w": "V",
    "s": "S",
    "z": "S",
    "c": "C",
    "j": "J",
    "a": "A",
    "u": "A",
    "e": "E",
    "i": "E",
    "y": "E",
    "o": "O",
}

SPELLED_MATCH_THRESHOLD = 0.72
PASS_THRESHOLD = 0.72


@dataclass(frozen=True)
class FilterResult:
    passed: bool
    score: float
    matched_tokens: int
    key_tokens: int


def tokenize_keys(keys: str) -> list[str]:
    return _WORD_RE.findall(fold_romanization(keys))


def tokenize_words(text: str) -> list[str]:
    return _WORD_RE.findall(fold_romanization(text))


def phonetic_skeleton(word: str) -> str:
    """Fold a romanized word into a fuzzy Indic phonetic skeleton."""
    letters = "".join(_WORD_RE.findall(fold_romanization(word)))
    out: list[str] = []
    i = 0
    while i < len(letters):
        matched = False
        for src, cls in _DIGRAPHS:
            if letters.startswith(src, i):
                out.append(cls)
                i += len(src)
                matched = True
                break
        if matched:
            continue
        ch = letters[i]
        out.append(_SINGLES.get(ch, ch.upper()))
        i += 1

    collapsed: list[str] = []
    for token in out:
        if not collapsed or collapsed[-1] != token:
            collapsed.append(token)
    return "".join(collapsed)


def _initial_class(word: str) -> str:
    skeleton = phonetic_skeleton(word)
    return skeleton[:1]


def _spelled_similarity(typed: str, candidate_word: str) -> float:
    left = phonetic_skeleton(typed)
    right = phonetic_skeleton(candidate_word)
    if not left or not right:
        return 0.0
    if left == right:
        return 1.0
    if right.startswith(left) and len(left) >= 3:
        return 0.9
    return SequenceMatcher(None, left, right).ratio()


_INITIAL_DIGRAPHS = {"th", "dh", "kh", "gh", "ph", "bh", "sh", "ch", "jh"}


def _is_initial_token(key_token: str) -> bool:
    return len(key_token) == 1 or key_token in _INITIAL_DIGRAPHS


def _token_score(key_token: str, candidate_word: str) -> float:
    if _is_initial_token(key_token):
        key_cls = _initial_class(key_token)
        word_cls = _initial_class(candidate_word)
        if key_cls and key_cls == word_cls:
            return 1.0
        return 0.0
    return _spelled_similarity(key_token, candidate_word)


def match_keys(keys: str, romanized_text: str) -> FilterResult:
    """Score how well romanized_text matches the typed key sequence.

    Key tokens are aligned in order against candidate words. Candidate words may
    be skipped (small penalty) so a short particle does not break an otherwise
    valid expansion, but every key token must match.
    """
    key_tokens = tokenize_keys(keys)
    words = tokenize_words(romanized_text)
    if not key_tokens:
        return FilterResult(passed=False, score=0.0, matched_tokens=0, key_tokens=0)
    if not words:
        return FilterResult(passed=False, score=0.0, matched_tokens=0, key_tokens=len(key_tokens))

    n = len(key_tokens)
    m = len(words)
    neg = (-1, -1.0, 10**6)
    dp: list[list[tuple[int, float, int]]] = [[neg] * (m + 1) for _ in range(n + 1)]
    dp[0][0] = (0, 0.0, 0)
    for j in range(1, m + 1):
        dp[0][j] = (0, 0.0, j)

    for i in range(1, n + 1):
        for j in range(1, m + 1):
            best = dp[i][j - 1]
            if best[0] >= 0:
                best = (best[0], best[1], best[2] + 1)

            prev = dp[i - 1][j - 1]
            token_score = _token_score(key_tokens[i - 1], words[j - 1])
            if prev[0] >= 0 and token_score >= SPELLED_MATCH_THRESHOLD:
                taken = (prev[0] + 1, prev[1] + token_score, prev[2])
                if taken[0] > best[0] or (
                    taken[0] == best[0]
                    and (taken[1] > best[1] or (taken[1] == best[1] and taken[2] < best[2]))
                ):
                    best = taken
            dp[i][j] = best

    matched, score_sum, skips = dp[n][m]
    if matched < n:
        partial = matched / n
        return FilterResult(
            passed=False,
            score=round(partial * 0.5, 4),
            matched_tokens=max(matched, 0),
            key_tokens=n,
        )

    mean = score_sum / n
    skip_penalty = min(0.25, 0.06 * skips)
    score = max(0.0, mean - skip_penalty)
    return FilterResult(
        passed=score >= PASS_THRESHOLD,
        score=round(score, 4),
        matched_tokens=matched,
        key_tokens=n,
    )


def filter_candidates(keys: str, candidates: list[dict]) -> tuple[list[dict], bool]:
    """Attach filter scores and keep candidates that pass.

    Returns (survivors, used_fallback). If nothing passes, the original
    generator order is returned with used_fallback=True so the AAC UI is
    never left empty solely because romanization was unusual.
    """
    scored: list[dict] = []
    survivors: list[dict] = []
    for candidate in candidates:
        result = match_keys(keys, candidate["romanized_text"])
        item = dict(candidate)
        item["filter_score"] = result.score
        item["_passed"] = result.passed
        scored.append(item)
        if result.passed:
            survivors.append(item)

    if survivors:
        survivors.sort(key=lambda c: float(c.get("filter_score") or 0.0), reverse=True)
        for item in survivors:
            item.pop("_passed", None)
        return survivors, False

    for item in scored:
        item.pop("_passed", None)
    return scored, True
