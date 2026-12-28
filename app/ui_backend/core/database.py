"""Async SQLAlchemy engine, session factory, and database initialization."""

import logging
import os
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import declarative_base

from core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


def _extract_db_config(url: str) -> tuple[str, bool]:
    """Normalize DB URL for asyncpg/aiosqlite and report whether TLS SSL is requested."""
    url = url.strip()
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+asyncpg://", 1)
    elif url.startswith("postgresql://") and "+asyncpg" not in url:
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)

    if url.startswith("sqlite") and os.environ.get("VERCEL") and "///lecturemind.db" in url:
        url = url.replace("///lecturemind.db", "////tmp/lecturemind.db", 1)

    use_ssl = False
    if url.startswith("postgresql+asyncpg://"):
        parsed = urlparse(url)
        query = parse_qs(parsed.query, keep_blank_values=True)
        ssl_vals = [v.lower() for v in query.pop("sslmode", [])]
        query.pop("channel_binding", None)
        if any(v in ("require", "verify-ca", "verify-full", "prefer") for v in ssl_vals):
            use_ssl = True
        clean_query = urlencode(query, doseq=True)
        url = urlunparse(parsed._replace(query=clean_query))

    return url, use_ssl


def _normalize_db_url(url: str) -> str:
    """Normalize database connection string for async drivers."""
    normalized, _ = _extract_db_config(url)
    return normalized


db_url, _use_ssl = _extract_db_config(settings.database_url)

# Engine arguments
engine_kwargs: dict = {"echo": False}
if "sqlite" in db_url:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300
    if _use_ssl:
        engine_kwargs["connect_args"] = {"ssl": "require"}

engine = create_async_engine(db_url, **engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)

Base = declarative_base()


async def init_db():
    """Create database tables if they do not exist."""
    import core.models  # noqa: F401 - ensure all models are registered on Base.metadata
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def get_db():
    """Yield a database session for a request and close it afterwards."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
