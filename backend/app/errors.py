"""Application errors that map to HTTP responses."""

from __future__ import annotations


class ConfigError(Exception):
    """Raised when a required Sarvam credential or setting is missing."""

    def __init__(self, message: str, status_code: int = 503) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class UpstreamError(Exception):
    """Raised when a Sarvam API call fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
