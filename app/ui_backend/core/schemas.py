"""Pydantic models for the HTTP API and the WebSocket message payloads in LectureMind AI."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

# ── Lecture sessions ──────────────────────────────────────────────────────────


class SessionResponse(BaseModel):
    """A lecture session row (``GET /api/session/{id}``)."""

    id: str
    title: str | None
    created_at: datetime
    updated_at: datetime
    last_notes_version: int
    vocabulary: str | None = None
    notes_focus: str | None = None
    source_type: str = "recording"
    source_url: str | None = None
    note_format: str = "academic"
    duration_seconds: int = 0

    model_config = ConfigDict(from_attributes=True)


class SessionDetails(BaseModel):
    """Editable per-lecture settings (``PATCH /api/session/{id}``)."""

    title: str | None = None
    vocabulary: str | None = None
    notes_focus: str | None = None
    note_format: str | None = None


class NotesEdit(BaseModel):
    """A user's own edited version of the notes (``PUT /api/session/{id}/notes``)."""

    notes_md: str


class TranscriptResponse(BaseModel):
    """The whole transcript of a session joined into one string."""

    session_id: str
    text: str
    segment_count: int


class NotesResponse(BaseModel):
    """The latest generated notes for a session, as Markdown."""

    session_id: str
    version: int
    notes_md: str
    note_format: str = "academic"
    created_at: datetime


class AudioChunkResponse(BaseModel):
    """One uploaded 5-second audio chunk and what happened to it."""

    id: UUID
    chunk_index: int
    s3_key: str | None
    size_bytes: int
    received_at: datetime
    decode_ok: bool
    transcribed_ok: bool
    error: str | None
    deleted_from_s3: bool
    deleted_at: datetime | None

    model_config = ConfigDict(from_attributes=True)


class AudioChunksListResponse(BaseModel):
    """All chunks of a session, in upload order."""

    session_id: str
    chunks: list[AudioChunkResponse]


class CleanupResponse(BaseModel):
    """Result of a retention-cleanup pass."""

    sessions_scanned: int
    chunks_deleted: int
    errors: list[str]


class DocumentUploadResponse(BaseModel):
    """A slide deck, document or image attached to a session."""

    id: UUID
    filename: str
    file_type: str  # pdf | pptx | docx | image
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ── Study Materials (MCQs, Quizzes, Flashcards) ──────────────────────────────


class StudyMaterialRequest(BaseModel):
    """Request to generate study aids (MCQ, quiz, flashcard)."""

    material_type: str = "mcq"  # "mcq" | "quiz" | "flashcard"
    count: int = 5
    focus: str | None = None


class StudyMaterialResponse(BaseModel):
    """Generated or retrieved study material."""

    id: UUID
    session_id: str
    material_type: str
    title: str | None = None
    content_json: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class YouTubeImportRequest(BaseModel):
    """Import a lecture via YouTube URL."""

    url: str
    title: str | None = None
    note_format: str | None = "academic"


# ── Chat ──────────────────────────────────────────────────────────────────────


class ChatTurn(BaseModel):
    """One earlier message in the chat."""

    role: str  # "user" | "assistant"
    text: str


class ChatRequest(BaseModel):
    """A question about the lecture, optionally with a pasted image."""

    message: str
    image_base64: str | None = None
    image_media_type: str | None = None
    history: list[ChatTurn] = []


class ChatMessageOut(BaseModel):
    """A stored chat turn (``GET /api/session/{id}/chat``)."""

    id: UUID
    role: str
    text: str
    provider: str | None = None
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class ChatResponse(BaseModel):
    """The assistant's answer and which provider produced it."""

    answer: str
    session_id: str
    provider: str | None = None
    fallback: str | None = None
    question_id: UUID | None = None
    answer_id: UUID | None = None


# ── WebSocket messages (server → browser) ─────────────────────────────────────


class TranscriptDelta(BaseModel):
    """A newly transcribed segment."""

    type: str = "transcript_delta"
    text: str
    chunk: int
    segment_id: str
    ts_start: float
    ts_end: float


class NotesUpdate(BaseModel):
    """A new version of the notes."""

    type: str = "notes_update"
    notes_md: str
    version: int


class StatusMessage(BaseModel):
    """A human-readable status line shown in the toolbar."""

    type: str = "status"
    message: str


# ── Settings ──────────────────────────────────────────────────────────────────


class AuthStatus(BaseModel):
    """Authentication status."""

    source: str
    detail: str
    key_masked: str | None = None
    profile_on_disk: bool = False
    sdk_version: str = "1.0.0"
    sdk_supports_profiles: bool = False
    warnings: list[str] = []


class SettingsResponse(BaseModel):
    """LectureMind AI settings view."""

    auth: AuthStatus
    vision_model: str = "gemini-2.0-flash"
    ollama_model: str = "llama3:latest"
    whisper_model: str
    notes_interval_seconds: int
    storage_quota_mb: int
    audio_retention_days: int
    whisper_language: str = "en"
    whisper_vocabulary: str = ""
    registration_open: bool
    registration_approval: bool = False
    mail_configured: bool
    max_locked_lectures: int
    text_provider: str
    active_text_provider: str
    vision_provider: str
    active_vision_provider: str
    claude_text_model: str = "llama-3.3-70b-versatile"
    gemini_model: str
    gemini_key_masked: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    groq_key_masked: str | None = None
    openai_model: str = "llama-3.3-70b-versatile"
    openai_key_masked: str | None = None
    default_note_format: str = "academic"
    custom_system_prompt: str = ""
    google_client_id: str = ""
    google_picker_api_key: str = ""
    google_client_secret_masked: str | None = None
    google_redirect_uri: str = ""
    ollama_base_url: str = "http://localhost:11434"
    ollama_reachable: bool = False
    restart_required: list[str] = []


class SettingsUpdate(BaseModel):
    """Partial update from Settings."""

    model_config = ConfigDict(extra="ignore")

    anthropic_api_key: str | None = None
    vision_model: str | None = None
    ollama_model: str | None = None
    whisper_model: str | None = None
    notes_interval_seconds: int | None = None
    storage_quota_mb: int | None = None
    audio_retention_days: int | None = None
    whisper_language: str | None = None
    whisper_vocabulary: str | None = None
    registration_open: bool | None = None
    registration_approval: bool | None = None
    max_locked_lectures: int | None = None
    text_provider: str | None = None
    vision_provider: str | None = None
    claude_text_model: str | None = None
    gemini_model: str | None = None
    gemini_api_key: str | None = None
    groq_model: str | None = None
    groq_api_key: str | None = None
    openai_model: str | None = None
    openai_api_key: str | None = None
    default_note_format: str | None = None
    custom_system_prompt: str | None = None
    google_client_id: str | None = None
    google_picker_api_key: str | None = None
    google_client_secret: str | None = None


class ProviderTest(BaseModel):
    """Result of a connectivity check."""

    provider: str
    ok: bool
    detail: str


class ModelOption(BaseModel):
    """One entry in a provider's model dropdown."""

    id: str
    label: str


# ── Accounts ──────────────────────────────────────────────────────────────────


class LoginRequest(BaseModel):
    """Sign-in form."""

    username: str
    password: str


class UserResponse(BaseModel):
    """A user as returned to the client — never includes password hash."""

    id: UUID
    username: str
    email: str | None = None
    is_admin: bool
    disabled: bool
    quota_mb: int | None = None
    email_verified: bool = True
    approved: bool = True
    is_demo: bool = False
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class AccountDelete(BaseModel):
    """Password confirmation for deleting one's own account."""

    password: str


class RegistrationPending(BaseModel):
    """Reply to a registration that needs email verification."""

    pending_verification: bool = True
    email: str
    message: str


class UserCreate(BaseModel):
    """Admin-created account."""

    username: str
    password: str
    email: str | None = None
    is_admin: bool = False
    is_demo: bool = False


class SessionOwner(BaseModel):
    """Admin: change lecture owner."""

    username: str


class SessionShares(BaseModel):
    """Who a lecture is shared with."""

    usernames: list[str]


class UserName(BaseModel):
    """Registered account summary."""

    username: str
    is_demo: bool = False


class RegisterRequest(BaseModel):
    """Self-registration from the sign-in page."""

    username: str
    email: str
    password: str


class ProfileUpdate(BaseModel):
    """Profile update."""

    email: str | None = None


class RegistrationStatus(BaseModel):
    """What the sign-in page may offer."""

    registration_open: bool
    registration_approval: bool = False
    password_reset_available: bool
    demo_available: bool = False


class ForgotPasswordRequest(BaseModel):
    """Request a password reset link."""

    identifier: str


class ResetPasswordRequest(BaseModel):
    """Complete a password reset with token."""

    token: str
    new_password: str


class PasswordChange(BaseModel):
    """Password change for current user."""

    current_password: str
    new_password: str


class PasswordReset(BaseModel):
    """Admin setting a new password."""

    new_password: str


class UserUpdate(BaseModel):
    """Admin edits to a user."""

    quota_mb: int | None = None
    clear_quota: bool = False


class StorageUsage(BaseModel):
    """Retained audio storage usage."""

    used_bytes: int
    quota_bytes: int
    locked_count: int = 0
    lock_limit: int = 0
    retention_days: int = 14


# ── History ───────────────────────────────────────────────────────────────────


class SessionSummary(BaseModel):
    """One row in My Lectures library."""

    id: str
    title: str | None
    created_at: datetime
    updated_at: datetime
    segment_count: int
    notes_version: int
    duration_seconds: int
    has_audio: bool
    source_type: str = "recording"
    source_url: str | None = None
    note_format: str = "academic"
    locked: bool = False
    owner: str | None = None
    drive_saved_at: datetime | None = None
    can_edit: bool = True
    shared_by: str | None = None
    shared_with: list[str] = []


class SessionRename(BaseModel):
    """New title for a lecture."""

    title: str


class SessionLock(BaseModel):
    """Keep or release a lecture."""

    locked: bool


class DriveStatus(BaseModel):
    """Google Drive status."""

    available: bool
    connected: bool
    email: str | None = None
    auto_export: bool = False
    folder_name: str = "LectureMind AI"
    folder_url: str | None = None
    picker_available: bool = False


class DriveUpdate(BaseModel):
    """Update Drive settings."""

    auto_export: bool | None = None
    folder_name: str | None = None
    folder_id: str | None = None


class DrivePickerToken(BaseModel):
    """Drive picker token."""

    access_token: str
    api_key: str
    app_id: str
