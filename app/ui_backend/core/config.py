"""Application settings for LectureMind AI.

Values come from environment variables or ``STATE_DIR/.env`` (pydantic-settings),
with the defaults below. API keys can also be set from the Settings panel or
environment variables (GEMINI_API_KEY, GROQ_API_KEY).
"""

import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Directory where persistent configurations and state live.
STATE_DIR = Path(os.environ.get("STATE_DIR", Path(__file__).resolve().parent.parent))


class Settings(BaseSettings):
    """LectureMind AI system configuration."""

    # Application
    app_name: str = "LectureMind AI"

    # Database: Supports PostgreSQL (Neon, Supabase, Vercel Postgres) and local SQLite fallback
    database_url: str = (
        os.environ.get("DATABASE_URL")
        or os.environ.get("POSTGRES_URL")
        or (
            "sqlite+aiosqlite:////tmp/lecturemind.db"
            if os.environ.get("VERCEL")
            else "sqlite+aiosqlite:///lecturemind.db"
        )
    )


    # Speech-to-Text
    whisper_model: str = "small"
    whisper_language: str = "en"
    whisper_vocabulary: str = ""

    # Notes Generation cadence & system prompts
    notes_interval_seconds: int = 60
    default_note_format: str = "academic"  # "academic" | "cornell" | "detailed" | "executive"
    custom_system_prompt: str = ""

    # Supported AI Providers: ONLY Google Gemini (primary) and Groq (alternative)
    text_provider: str = "gemini"  # "gemini" | "groq"
    vision_provider: str = "gemini"

    # Google Gemini API
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash"

    # Groq API
    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"

    # Backward compatibility placeholders
    anthropic_api_key: str | None = None
    vision_model: str = "gemini-3.5-flash"
    claude_text_model: str = "llama-3.3-70b-versatile"
    openai_api_key: str | None = None
    openai_model: str = "llama-3.3-70b-versatile"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3:latest"

    # S3 / Cloud Object Storage (Cloudflare R2, AWS S3, MinIO)
    s3_endpoint_url: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_bucket: str = "lecture-audio"
    s3_region: str = "us-east-1"
    s3_secure: bool = False

    # Security & Auth
    secret_key: str = os.environ.get("SECRET_KEY", "lecturemind-default-secure-dev-key-change-in-prod")
    session_days: int = 30

    # User registration & limits
    registration_open: bool = True
    registration_approval: bool = False
    max_upload_mb: int = 50
    max_locked_lectures: int = 10
    storage_quota_mb: int = 500

    # Retention
    audio_retention_days: int = 14
    cleanup_interval_hours: int = 24

    # Email / Outgoing Mail
    mail_username: str = ""
    mail_password: str = ""
    mail_from: str = ""
    mail_from_name: str = "LectureMind AI"
    mail_reply_to: str = ""
    mail_server: str = "smtp.gmail.com"
    mail_port: int = 465
    public_url: str = ""
    support_email: str = ""

    # Google OAuth / Drive integration
    google_client_id: str = ""
    google_client_secret: str | None = None
    google_picker_api_key: str = ""

    model_config = SettingsConfigDict(
        env_file=str(STATE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """The single shared ``Settings`` instance."""
    return Settings()
