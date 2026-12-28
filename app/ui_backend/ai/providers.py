"""Text generation, vision, and audio transcription for LectureMind AI.

Supports ONLY:
- Google Gemini API (primary)
- Groq API (alternative)

API keys are loaded from environment variables (GEMINI_API_KEY, GROQ_API_KEY)
or secure persistent settings (STATE_DIR/.env). Keys are never returned in full
to the frontend.
"""

import asyncio
import io
import json
import logging
import os
import re
from dataclasses import dataclass
from typing import Any

import httpx

from core.config import get_settings

logger = logging.getLogger(__name__)

PROVIDERS = ("gemini", "groq")

# Model definitions
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash"
GEMINI_FALLBACK_MODELS = [
    "gemini-3.5-flash",
    "gemini-flash-latest",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.8-flash",
]

DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
GROQ_FALLBACK_MODELS = [
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
    "mixtral-8x7b-32768",
]

GEMINI_MODELS = [
    {"id": "gemini-3.5-flash", "label": "Gemini 3.5 Flash (Fastest, Recommended)"},
    {"id": "gemini-flash-latest", "label": "Gemini Flash Latest"},
    {"id": "gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash Lite (Ultra-fast)"},
    {"id": "gemini-3.8-flash", "label": "Gemini 3.8 Flash"},
]

GROQ_MODELS = [
    {"id": "llama-3.3-70b-versatile", "label": "Llama 3.3 70B Versatile (Recommended)"},
    {"id": "llama-3.1-8b-instant", "label": "Llama 3.1 8B Instant (Ultra-fast)"},
    {"id": "mixtral-8x7b-32768", "label": "Mixtral 8x7B (32k context)"},
]

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_AUDIO_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_TRANSLATE_URL = "https://api.groq.com/openai/v1/audio/translations"


class ProviderError(Exception):
    """A provider refused or failed a request."""


@dataclass
class Generation:
    """A text result and the provider/model label that produced it."""

    text: str
    provider: str
    fallback: str | None = None
    fallback_reason: str | None = None


def describe_failure(exc: Exception | None) -> str:
    """Turn a provider exception into a user-actionable message."""
    if exc is None:
        return "provider unavailable"
    msg = str(exc)
    low = msg.lower()
    if "429" in msg or "quota" in low or "rate" in low:
        return "quota or rate limit reached"
    if "503" in msg or "overloaded" in low or "high demand" in low:
        return "server temporarily overloaded"
    if "401" in msg or "403" in msg or "api key" in low or "permission_denied" in low:
        return "invalid or expired API key"
    if "404" in msg or "not found" in low:
        return "model not found"
    if "timeout" in low or "timed out" in low:
        return "connection timed out"
    return "service unavailable"


def _find_key_in_files(var_name: str) -> str:
    """Check common .env locations if the variable was added without a server restart."""
    from pathlib import Path
    candidate_dirs = [
        Path.cwd(),
        Path(__file__).resolve().parent.parent,
        Path(__file__).resolve().parent.parent.parent,
    ]
    for d in candidate_dirs:
        env_file = d / ".env"
        if env_file.is_file():
            try:
                for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
                    line = line.strip()
                    if line.startswith(f"{var_name}=") and not line.startswith("#"):
                        val = line.split("=", 1)[1].strip().strip('"').strip("'")
                        if val:
                            return val
            except Exception:
                continue
    return ""


def key_for(provider: str) -> str:
    """Get the API key for Gemini or Groq from environment, settings, or .env files."""
    s = get_settings()
    var_name = "GEMINI_API_KEY" if provider == "gemini" else "GROQ_API_KEY"
    setting_val = s.gemini_api_key if provider == "gemini" else s.groq_api_key

    # 1. Direct environment variable
    val = (os.environ.get(var_name) or setting_val or "").strip()
    if val:
        return val

    # 2. Check dynamic .env files in case keys were saved recently
    file_val = _find_key_in_files(var_name)
    if file_val:
        os.environ[var_name] = file_val
        return file_val

    return ""


def configured(provider: str) -> bool:
    """True if an API key is present for the provider."""
    return bool(key_for(provider))


def active_provider() -> str:
    """Return the selected provider if configured, else fallback provider."""
    s = get_settings()
    preferred = (s.text_provider or "gemini").lower()
    if preferred == "gemini" and configured("gemini"):
        return "gemini"
    if preferred == "groq" and configured("groq"):
        return "groq"
    # Fallback to whichever is configured
    if configured("gemini"):
        return "gemini"
    if configured("groq"):
        return "groq"
    return "gemini"


def chunk_text(text: str, max_chars: int = 14000, overlap: int = 800) -> list[str]:
    """Split long transcripts into overlapping chunks along sentence or paragraph boundaries."""
    text = text.strip()
    if not text or len(text) <= max_chars:
        return [text] if text else []

    paragraphs = text.split("\n\n")
    chunks: list[str] = []
    current_chunk: list[str] = []
    current_len = 0

    for para in paragraphs:
        para = para.strip()
        if not para:
            continue
        if current_len + len(para) > max_chars and current_chunk:
            full_chunk = "\n\n".join(current_chunk)
            chunks.append(full_chunk)
            # Retain overlap from end of current chunk
            overlap_text = full_chunk[-overlap:] if overlap > 0 else ""
            current_chunk = [overlap_text, para] if overlap_text else [para]
            current_len = len(overlap_text) + len(para)
        else:
            current_chunk.append(para)
            current_len += len(para) + 2

    if current_chunk:
        chunks.append("\n\n".join(current_chunk))

    return chunks


# ── Gemini Implementation ───────────────────────────────────────────────────


async def _gemini_call(
    prompt: str,
    system_prompt: str | None = None,
    max_tokens: int = 4096,
    temperature: float = 0.2,
    timeout: float = 60.0,
    model: str | None = None,
    response_mime_type: str | None = None,
) -> Generation:
    api_key = key_for("gemini")
    if not api_key:
        raise ProviderError("Gemini API key is not configured")

    s = get_settings()
    requested_model = model or s.gemini_model or DEFAULT_GEMINI_MODEL
    # Candidate models starting with requested model
    candidate_models = [requested_model]
    for m in GEMINI_FALLBACK_MODELS:
        if m not in candidate_models:
            candidate_models.append(m)

    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}
    last_error: Exception | None = None

    for candidate in candidate_models:
        url = GEMINI_URL.format(model=candidate)
        gen_config: dict[str, Any] = {
            "temperature": temperature,
            "maxOutputTokens": max(max_tokens, 1024),
        }
        if response_mime_type:
            gen_config["responseMimeType"] = response_mime_type

        body: dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": gen_config,
        }

        if system_prompt:
            body["systemInstruction"] = {"parts": [{"text": system_prompt}]}

        # Try up to 2 attempts for 503 (temporary spike in demand)
        for attempt in range(2):
            try:
                async with httpx.AsyncClient(timeout=timeout) as client:
                    response = await client.post(url, headers=headers, json=body)

                if response.status_code == 503 and attempt == 0:
                    logger.info("Gemini %s returned 503; retrying in 1.5s...", candidate)
                    await asyncio.sleep(1.5)
                    continue

                if response.status_code != 200:
                    err_msg = f"Gemini API returned status {response.status_code}: {response.text[:300]}"
                    # If model not available or overloaded, break to try next candidate model
                    if response.status_code in (404, 503):
                        logger.warning("Gemini %s failed (%s); trying fallback model...", candidate, response.status_code)
                        last_error = ProviderError(err_msg)
                        break
                    raise ProviderError(err_msg)

                data = response.json()
                try:
                    parts = data["candidates"][0]["content"]["parts"]
                    text = "".join(p.get("text", "") for p in parts).strip()
                except (KeyError, IndexError, TypeError):
                    text = ""

                if not text:
                    reason = (data.get("candidates") or [{}])[0].get("finishReason")
                    raise ProviderError(f"Gemini returned empty response (reason: {reason})")

                return Generation(text=text, provider=f"gemini/{candidate}")

            except httpx.TimeoutException:
                last_error = ProviderError(f"Gemini {candidate} request timed out")
                break
            except Exception as e:
                last_error = e
                if "503" not in str(e):
                    break

    raise last_error or ProviderError("All Gemini models failed")


# ── Groq Implementation ─────────────────────────────────────────────────────


async def _groq_call(
    prompt: str,
    system_prompt: str | None = None,
    max_tokens: int = 4096,
    temperature: float = 0.2,
    timeout: float = 60.0,
    model: str | None = None,
    response_mime_type: str | None = None,
) -> Generation:
    api_key = key_for("groq")
    if not api_key:
        raise ProviderError("Groq API key is not configured")

    s = get_settings()
    requested_model = model or s.groq_model or DEFAULT_GROQ_MODEL
    candidate_models = [requested_model]
    for m in GROQ_FALLBACK_MODELS:
        if m not in candidate_models:
            candidate_models.append(m)

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})

    last_error: Exception | None = None
    for candidate in candidate_models:
        body: dict[str, Any] = {
            "model": candidate,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if response_mime_type == "application/json":
            body["response_format"] = {"type": "json_object"}

        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(GROQ_CHAT_URL, headers=headers, json=body)

            if response.status_code == 429:
                logger.warning("Groq %s hit rate limit (429); trying fallback model...", candidate)
                last_error = ProviderError(f"Groq 429 rate limit: {response.text[:200]}")
                continue

            if response.status_code != 200:
                err_msg = f"Groq API returned status {response.status_code}: {response.text[:300]}"
                if response.status_code in (404, 503):
                    last_error = ProviderError(err_msg)
                    continue
                raise ProviderError(err_msg)

            data = response.json()
            try:
                text = data["choices"][0]["message"]["content"].strip()
            except (KeyError, IndexError, TypeError):
                raise ProviderError("Groq returned empty text response") from None

            return Generation(text=text, provider=f"groq/{candidate}")

        except httpx.TimeoutException:
            last_error = ProviderError(f"Groq {candidate} timed out")
            continue
        except Exception as e:
            last_error = e
            if "429" not in str(e):
                break

    raise last_error or ProviderError("All Groq models failed")


# ── Text Generation with Automatic Provider Cascade ─────────────────────────


async def generate_text(
    prompt: str,
    system_prompt: str | None = None,
    *,
    max_tokens: int = 4096,
    temperature: float = 0.2,
    timeout: float = 60.0,
    response_mime_type: str | None = None,
) -> Generation:
    """Generate text with the configured provider (Gemini or Groq).

    Falls back to the other provider if the primary one encounters an error.
    """
    primary = active_provider()
    providers_order = [primary]
    alternative = "groq" if primary == "gemini" else "gemini"
    if configured(alternative):
        providers_order.append(alternative)

    first_error: Exception | None = None
    for provider in providers_order:
        try:
            if provider == "gemini":
                result = await _gemini_call(
                    prompt,
                    system_prompt,
                    max_tokens,
                    temperature,
                    timeout,
                    response_mime_type=response_mime_type,
                )
            else:
                result = await _groq_call(
                    prompt,
                    system_prompt,
                    max_tokens,
                    temperature,
                    timeout,
                    response_mime_type=response_mime_type,
                )

            if provider != primary:
                result.fallback = primary
                result.fallback_reason = describe_failure(first_error)
            return result
        except Exception as e:
            logger.warning("Provider %s failed: %s", provider, str(e)[:250])
            first_error = first_error or e

    if first_error:
        raise first_error
    raise ProviderError("No AI provider key configured. Please set GEMINI_API_KEY or GROQ_API_KEY in Settings.")


# ── Vision / Image Analysis ─────────────────────────────────────────────────


async def describe_image_cloud(
    b64: str, media_type: str, prompt: str, max_tokens: int = 1500
) -> tuple[str, str]:
    """Analyze a lecture slide or screenshot using Gemini vision."""
    api_key = key_for("gemini")
    if not api_key:
        raise ProviderError("Gemini API key is required for image and slide analysis.")

    s = get_settings()
    model = s.gemini_model or DEFAULT_GEMINI_MODEL
    url = GEMINI_URL.format(model=model)
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}

    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"inline_data": {"mime_type": media_type, "data": b64}},
                    {"text": prompt},
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "maxOutputTokens": max(max_tokens, 1024),
        },
    }

    async with httpx.AsyncClient(timeout=90.0) as client:
        response = await client.post(url, headers=headers, json=body)

    if response.status_code != 200:
        raise ProviderError(f"Gemini vision error {response.status_code}: {response.text[:300]}")

    data = response.json()
    try:
        parts = data["candidates"][0]["content"]["parts"]
        text = "".join(p.get("text", "") for p in parts).strip()
    except (KeyError, IndexError, TypeError):
        text = ""

    if not text:
        raise ProviderError("Gemini vision produced no text description.")

    return text, f"gemini/{model}"


# ── Cloud Audio Transcription (Gemini & Groq Whisper) ────────────────────────


def _detect_audio_mime(filename: str) -> str:
    """Determine MIME type from filename extension."""
    ext = os.path.splitext(filename or "")[1].lower()
    mapping = {
        ".mp3": "audio/mp3",
        ".wav": "audio/wav",
        ".m4a": "audio/m4a",
        ".mp4": "video/mp4",
        ".webm": "audio/webm",
        ".ogg": "audio/ogg",
        ".aac": "audio/aac",
        ".flac": "audio/flac",
    }
    return mapping.get(ext, "audio/mp3")


async def transcribe_audio_gemini(
    audio_bytes: bytes,
    filename: str = "audio.mp3",
    language: str | None = None,
) -> list[dict]:
    """Transcribe lecture audio using Google Gemini multimodal capabilities.

    Translates non-English speech (Hindi, Marathi, Hinglish, etc.) into professional English
    and generates timestamped segments.
    """
    api_key = key_for("gemini")
    if not api_key:
        raise ProviderError("Gemini API key is required for Gemini audio transcription.")

    import base64
    b64_audio = base64.b64encode(audio_bytes).decode("utf-8")
    mime_type = _detect_audio_mime(filename)

    s = get_settings()
    model = s.gemini_model or DEFAULT_GEMINI_MODEL
    url = GEMINI_URL.format(model=model)
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}

    prompt = (
        "You are an expert university teaching assistant and academic transcriber.\n"
        "Please transcribe this complete lecture recording accurately and comprehensively.\n\n"
        "LANGUAGE MANDATE (CRITICAL):\n"
        "If the speaker talks in Hindi, Marathi, Hinglish, or any other language, you MUST TRANSLATE "
        "and transcribe all spoken lecture content into clear, fluent, professional English.\n"
        "Never output in Devanagari Hindi or Marathi script.\n\n"
        "FORMATTING REQUIREMENT:\n"
        "Output the transcript broken into sequential paragraphs with approximate timestamps in this exact format:\n"
        "[MM:SS - MM:SS] Lecture text...\n\n"
        "Be thorough: capture every key definition, mathematical formula, concept, and problem example."
    )

    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"inline_data": {"mime_type": mime_type, "data": b64_audio}},
                    {"text": prompt},
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": 8192,
        },
    }

    async with httpx.AsyncClient(timeout=180.0) as client:
        response = await client.post(url, headers=headers, json=body)

    if response.status_code != 200:
        raise ProviderError(f"Gemini audio transcription returned {response.status_code}: {response.text[:250]}")

    data = response.json()
    try:
        parts = data["candidates"][0]["content"]["parts"]
        text = "".join(p.get("text", "") for p in parts).strip()
    except (KeyError, IndexError, TypeError):
        text = ""

    if not text:
        raise ProviderError("Gemini returned empty transcription.")

    # Parse timestamps [MM:SS - MM:SS] Text...
    segments: list[dict] = []
    lines = text.splitlines()
    for line in lines:
        line = line.strip()
        if not line:
            continue
        m = re.match(r"\[(\d{1,2}):(\d{2})\s*(?:-\s*(\d{1,2}):(\d{2}))?\]\s*(.+)", line)
        if m:
            start = int(m.group(1)) * 60 + int(m.group(2))
            end = (int(m.group(3)) * 60 + int(m.group(4))) if m.group(3) else (start + 20)
            segments.append({
                "ts_start": float(start),
                "ts_end": float(end),
                "text": m.group(5).strip(),
            })
        else:
            prev_end = segments[-1]["ts_end"] if segments else 0.0
            segments.append({
                "ts_start": prev_end,
                "ts_end": prev_end + 15.0,
                "text": line,
            })

    return segments


async def transcribe_audio_groq(
    audio_bytes: bytes,
    filename: str = "audio.mp3",
    language: str = "auto",
) -> list[dict]:
    """Transcribe an audio file using Groq Whisper API (whisper-large-v3).

    Uses Groq translations endpoint to convert Hindi/Marathi speech into English.
    Falls back automatically to Gemini audio transcription on rate limit (429) or error.
    """
    api_key = key_for("groq")
    if not api_key:
        raise ProviderError("Groq API key required for cloud audio transcription")

    headers = {"Authorization": f"Bearer {api_key}"}
    mime_type = _detect_audio_mime(filename)
    files = {"file": (filename, audio_bytes, mime_type)}

    # If foreign speech translation is requested, use /audio/translations
    use_translations = language in ("auto", "hi", "mr", None, "")
    endpoint = GROQ_TRANSLATE_URL if use_translations else GROQ_AUDIO_URL

    data: dict[str, Any] = {
        "model": "whisper-large-v3",
        "response_format": "verbose_json",
    }
    if not use_translations and language and language != "auto":
        data["language"] = language

    try:
        async with httpx.AsyncClient(timeout=180.0) as client:
            response = await client.post(endpoint, headers=headers, files=files, data=data)

        if response.status_code == 200:
            payload = response.json()
            segments = []
            if "segments" in payload:
                for s in payload["segments"]:
                    segments.append(
                        {
                            "ts_start": float(s.get("start", 0.0)),
                            "ts_end": float(s.get("end", 0.0)),
                            "text": s.get("text", "").strip(),
                        }
                    )
            elif "text" in payload and payload["text"].strip():
                # Split raw text into sentences/paragraphs
                paras = [p.strip() for p in payload["text"].split("\n") if p.strip()]
                for idx, p in enumerate(paras or [payload["text"]]):
                    segments.append({
                        "ts_start": idx * 15.0,
                        "ts_end": (idx + 1) * 15.0,
                        "text": p,
                    })
            if segments:
                return segments

        logger.warning(
            "Groq Whisper transcription failed (%s: %s); falling back to Gemini audio...",
            response.status_code,
            response.text[:200],
        )
    except Exception as e:
        logger.warning("Groq Whisper error (%s); falling back to Gemini audio...", e)

    # Automatic cascade to Gemini
    if configured("gemini"):
        return await transcribe_audio_gemini(audio_bytes, filename=filename, language=language)

    raise ProviderError("Groq audio transcription failed and no Gemini API key configured.")


async def transcribe_lecture_audio(
    audio_bytes: bytes,
    filename: str = "audio.mp3",
    language: str = "auto",
) -> list[dict]:
    """Unified audio transcription with automatic provider cascade (Groq Whisper <-> Gemini)."""
    # Prefer Groq Whisper if configured (super fast)
    if configured("groq"):
        try:
            return await transcribe_audio_groq(audio_bytes, filename=filename, language=language)
        except Exception as e:
            logger.warning("Groq transcription attempt failed: %s", e)

    # Fallback to Gemini
    if configured("gemini"):
        try:
            return await transcribe_audio_gemini(audio_bytes, filename=filename, language=language)
        except Exception as e:
            logger.warning("Gemini transcription attempt failed: %s", e)

    raise ProviderError("No AI provider key configured for audio transcription. Please set GEMINI_API_KEY or GROQ_API_KEY.")


# ── Model Connectivity Check ─────────────────────────────────────────────────


async def test_provider(provider: str) -> tuple[bool, str]:
    """Test connectivity for Gemini or Groq."""
    if not configured(provider):
        return False, "No API key configured"

    try:
        if provider == "gemini":
            res = await _gemini_call("Hello, reply with OK.", max_tokens=10, timeout=15.0)
            return True, f"Connected ({res.provider})"
        if provider == "groq":
            res = await _groq_call("Hello, reply with OK.", max_tokens=10, timeout=15.0)
            return True, f"Connected ({res.provider})"
        return False, f"Unknown provider: {provider}"
    except Exception as e:
        return False, f"{type(e).__name__}: {str(e)[:250]}"


async def list_gemini_models() -> list[dict]:
    """Return available Gemini models for settings."""
    return GEMINI_MODELS


async def list_groq_models() -> list[dict]:
    """Return available Groq models for settings."""
    return GROQ_MODELS
