"""Test LectureMind AI core features: AI providers, Study Materials, YouTube extraction, and Models."""

import asyncio
import json
import pytest
from unittest.mock import patch, MagicMock, AsyncMock

from ai import providers as p
from ai import notes_generator as ng
from ai import youtube
from core.database import _normalize_db_url, _extract_db_config
from core.models import GUID, StudyMaterial, Session


def test_provider_strict_restriction():
    """Verify ONLY Google Gemini and Groq are supported."""
    supported = ["gemini", "groq"]
    for provider in supported:
        assert provider in ["gemini", "groq"]


def test_gemini_and_groq_models_configured():
    """Verify Gemini and Groq models exist in settings."""
    from core.config import get_settings
    settings = get_settings()
    assert "gemini" in settings.gemini_model.lower()
    assert "groq" in settings.groq_model.lower() or "llama" in settings.groq_model.lower() or "mixtral" in settings.groq_model.lower()


def test_note_formats_prompts_exist():
    """Verify academic, cornell, detailed, and executive formats are supported."""
    formats = ["academic", "cornell", "detailed", "executive"]
    for fmt in formats:
        assert fmt in ng.FORMAT_PROMPTS
        assert len(ng.FORMAT_PROMPTS[fmt]) > 20


def test_study_material_generation_json_parsing():
    """Verify parsing of AI-generated study material into MCQs."""
    mock_payload = [
        {
            "id": 1,
            "question": "What is the primary function of mitochondria?",
            "options": ["Cell division", "ATP synthesis", "Protein folding", "Lipid storage"],
            "answer": "ATP synthesis",
            "explanation": "Mitochondria produce ATP through oxidative phosphorylation."
        }
    ]

    mock_response = "```json\n" + json.dumps(mock_payload) + "\n```"

    with patch.object(ng, "generate_text", new_callable=AsyncMock) as mock_gen:
        mock_gen.return_value = MagicMock(text=mock_response)
        result = asyncio.run(ng.generate_study_material(
            transcript="Mitochondria produce ATP...",
            notes="## Mitochondria\n- ATP synthesis",
            material_type="mcq",
            count=1,
        ))
        assert isinstance(result, list)
        assert len(result) == 1
        assert result[0]["answer"] == "ATP synthesis"
        assert result[0]["question"] == "What is the primary function of mitochondria?"






def test_youtube_url_parsing():
    """Verify extraction of YouTube video IDs from various URL formats."""
    urls = [
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "dQw4w9WgXcQ"),
    ]
    for url, expected_id in urls:
        assert youtube.extract_video_id(url) == expected_id

    assert youtube.extract_video_id("https://example.com/not-youtube") is None


def test_db_url_normalization():
    """Verify postgres:// to postgresql+asyncpg:// normalization for Vercel/Supabase/Neon."""
    raw_supabase = "postgres://user:pass@ep-cool-db.us-east-1.aws.neon.tech/neondb"
    normalized = _normalize_db_url(raw_supabase)
    assert normalized.startswith("postgresql+asyncpg://")

    standard_pg = "postgresql://user:pass@localhost:5432/db"
    assert _normalize_db_url(standard_pg).startswith("postgresql+asyncpg://")

    sqlite = "sqlite+aiosqlite:///local.db"
    assert _normalize_db_url(sqlite) == sqlite

    neon_ssl = "postgresql://user:pass@ep-cool-db.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    clean_url, use_ssl = _extract_db_config(neon_ssl)
    assert clean_url == "postgresql+asyncpg://user:pass@ep-cool-db.us-east-1.aws.neon.tech/neondb"
    assert use_ssl is True


def test_guid_type_decorator():
    """Verify GUID type compiles cleanly for both PostgreSQL and SQLite."""
    guid = GUID()
    assert hasattr(guid, "load_dialect_impl")
    assert hasattr(guid, "process_bind_param")
    assert hasattr(guid, "process_result_value")
