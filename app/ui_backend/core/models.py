"""SQLAlchemy ORM models for LectureMind AI.

One ``Session`` represents one lecture. Hanging off it:
audio chunks, transcript segments, notes versions, uploaded documents,
study materials (MCQs, quizzes, flashcards), and chat conversations.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import relationship
from sqlalchemy.types import CHAR, TypeDecorator

from core.database import Base


class GUID(TypeDecorator):
    """Platform-independent GUID/UUID type.

    Uses PostgreSQL's native UUID type when running on Postgres,
    and CHAR(36) when running on SQLite.
    """

    impl = CHAR
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(PG_UUID(as_uuid=True))
        return dialect.type_descriptor(CHAR(36))

    def process_bind_param(self, value, dialect):
        if value is None:
            return value
        if dialect.name == "postgresql":
            return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))
        return str(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return value
        if isinstance(value, uuid.UUID):
            return value
        try:
            return uuid.UUID(str(value))
        except (ValueError, TypeError):
            return value


class User(Base):
    """An account in LectureMind AI."""

    __tablename__ = "users"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    username = Column(String(64), unique=True, nullable=False)
    email = Column(String(254), unique=True, nullable=True)  # stored lowercase
    password_hash = Column(Text, nullable=False)
    is_admin = Column(Boolean, default=False, nullable=False)
    disabled = Column(Boolean, default=False, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False, server_default="false")
    quota_mb = Column(Integer, nullable=True)
    email_verified = Column(Boolean, default=True, nullable=False, server_default="true")
    approved = Column(Boolean, default=True, nullable=False, server_default="true")
    created_at = Column(DateTime, default=datetime.utcnow)

    sessions = relationship("Session", back_populates="user")


class PasswordReset(Base):
    """Single-use password-reset and email-verification tokens."""

    __tablename__ = "password_resets"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    user_id = Column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash = Column(String(64), unique=True, nullable=False)
    purpose = Column(String(16), nullable=False, default="reset")  # "reset" | "verify"
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Session(Base):
    """A lecture recording, upload, or imported YouTube video."""

    __tablename__ = "sessions"

    id = Column(String(36), primary_key=True)
    user_id = Column(GUID(), ForeignKey("users.id"), nullable=True, index=True)
    title = Column(Text, nullable=True)
    vocabulary = Column(Text, nullable=True)
    notes_focus = Column(Text, nullable=True)
    source_type = Column(String(32), default="recording", nullable=False, server_default="recording")
    source_url = Column(Text, nullable=True)
    note_format = Column(String(32), default="academic", nullable=False, server_default="academic")
    duration_seconds = Column(Integer, default=0, nullable=False, server_default="0")
    locked = Column(Boolean, default=False, nullable=False, server_default="false")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    last_notes_version = Column(Integer, default=0)
    last_summarized_segment_id = Column(GUID(), nullable=True)

    audio_chunks = relationship(
        "AudioChunk", back_populates="session", cascade="all, delete-orphan"
    )
    transcript_segments = relationship(
        "TranscriptSegment", back_populates="session", cascade="all, delete-orphan"
    )
    notes_versions = relationship(
        "NotesVersion", back_populates="session", cascade="all, delete-orphan"
    )
    documents = relationship(
        "DocumentUpload", back_populates="session", cascade="all, delete-orphan"
    )
    study_materials = relationship(
        "StudyMaterial", back_populates="session", cascade="all, delete-orphan"
    )
    user = relationship("User", back_populates="sessions")


class AudioChunk(Base):
    """One 5-second audio chunk."""

    __tablename__ = "audio_chunks"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=False)
    chunk_index = Column(Integer, nullable=False)
    received_at = Column(DateTime, default=datetime.utcnow)
    s3_bucket = Column(Text, nullable=True)
    s3_key = Column(Text, nullable=True)
    size_bytes = Column(Integer, nullable=False)
    decode_ok = Column(Boolean, default=False)
    transcribed_ok = Column(Boolean, default=False)
    error = Column(Text, nullable=True)
    deleted_from_s3 = Column(Boolean, default=False)
    deleted_at = Column(DateTime, nullable=True)

    session = relationship("Session", back_populates="audio_chunks")

    __table_args__ = (Index("ix_audio_chunks_session_chunk", "session_id", "chunk_index"),)


class TranscriptSegment(Base):
    """A segment of transcribed lecture speech."""

    __tablename__ = "transcript_segments"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=False)
    chunk_index = Column(Integer, nullable=False)
    ts_start = Column(Float, nullable=False)
    ts_end = Column(Float, nullable=False)
    text = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    session = relationship("Session", back_populates="transcript_segments")

    __table_args__ = (Index("ix_transcript_segments_session_created", "session_id", "created_at"),)


class NotesVersion(Base):
    """A snapshot of lecture notes generated at a specific version."""

    __tablename__ = "notes_versions"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=False)
    version = Column(Integer, nullable=False)
    notes_md = Column(Text, nullable=False)
    note_format = Column(String(32), default="academic", nullable=False, server_default="academic")
    created_at = Column(DateTime, default=datetime.utcnow)

    session = relationship("Session", back_populates="notes_versions")

    __table_args__ = (Index("ix_notes_versions_session_version", "session_id", "version"),)


class DocumentUpload(Base):
    """A slide deck, PDF, Word doc, or slide image attached for context."""

    __tablename__ = "document_uploads"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=False)
    filename = Column(Text, nullable=False)
    file_type = Column(Text, nullable=False)  # "pdf", "pptx", "docx", or "image"
    extracted_text = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    session = relationship("Session", back_populates="documents")


class StudyMaterial(Base):
    """Generated study aids: MCQs, quizzes, and flashcards for a lecture."""

    __tablename__ = "study_materials"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    session_id = Column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    material_type = Column(String(32), nullable=False)  # "mcq" | "quiz" | "flashcard"
    title = Column(String(255), nullable=True)
    content_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    session = relationship("Session", back_populates="study_materials")


class DriveLink(Base):
    """A user's connected Google Drive account."""

    __tablename__ = "drive_links"

    user_id = Column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    google_email = Column(String(254), nullable=True)
    refresh_token = Column(Text, nullable=False)
    folder_name = Column(String(255), nullable=False, default="LectureMind AI")
    folder_id = Column(String(128), nullable=True)
    auto_export = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class DriveFile(Base):
    """A file saved to Google Drive."""

    __tablename__ = "drive_files"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    session_id = Column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    kind = Column(String(16), nullable=False)  # "notes" | "transcript" | "audio"
    file_id = Column(String(128), nullable=False)
    folder_id = Column(String(128), nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (Index("ix_drive_files_session_kind", "session_id", "kind", unique=True),)


class ChatMessage(Base):
    """One turn of AI Q&A about a lecture."""

    __tablename__ = "chat_messages"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    session_id = Column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role = Column(String(16), nullable=False)  # "user" | "assistant"
    text = Column(Text, nullable=False)
    provider = Column(String(64), nullable=True)
    user_id = Column(GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class SessionShare(Base):
    """A lecture shared with another user."""

    __tablename__ = "session_shares"

    session_id = Column(String(36), ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True)
    user_id = Column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at = Column(DateTime, default=datetime.utcnow)
