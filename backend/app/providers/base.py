"""Expansion provider interface.

Day 3-4 can add a sarvam-30b LoRA provider behind this interface without
changing the HTTP routes.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field


@dataclass
class ExpansionContext:
    keys: str
    partner: str = ""
    already_said: list[str] = field(default_factory=list)
    vocabulary: list[str] = field(default_factory=list)
    language: str = "hindi"


@dataclass
class GeneratedCandidate:
    native_text: str
    romanized_text: str
    english_gloss: str = ""


class ExpansionProvider(ABC):
    name: str = "base"

    @abstractmethod
    async def generate_candidates(self, context: ExpansionContext) -> list[GeneratedCandidate]:
        """Return 8-10 diverse expansion candidates."""
        raise NotImplementedError
