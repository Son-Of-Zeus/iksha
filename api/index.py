"""Expose the existing FastAPI routes as one Vercel function."""

from backend.app.main import app

__all__ = ["app"]
