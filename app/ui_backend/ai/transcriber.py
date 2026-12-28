"""Speech-to-text for LectureMind AI.

Supports cloud transcription via Groq Whisper API (whisper-large-v3) for fast,
serverless-ready transcription, and local faster-whisper on CPU when available.
"""

import array
import asyncio
import logging
import math
import os
import re
import subprocess
import tempfile
import threading
import wave
from collections import Counter, deque
from concurrent.futures import ThreadPoolExecutor

from ai.providers import configured, key_for, transcribe_audio_groq
from core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

_model = None
_executor = ThreadPoolExecutor(max_workers=2)
RMS_SILENCE_THRESHOLD = 0.008

_recent_segments: dict[str, deque[str]] = {}
_session_prompts: dict[str, str] = {}
_PROMPT_MAX_CHARS = 600
_recent_lock = threading.Lock()
_DEDUP_WINDOW = 4
_MIN_DEDUP_WORDS = 5


def _normalize(text: str) -> str:
    """Lowercase, drop punctuation, collapse whitespace."""
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", text.lower())).strip()


def build_prompt(title: str | None, vocabulary: str | None, global_vocabulary: str = "") -> str:
    """Compose initial prompt from known lecture title and terms."""
    parts = []
    if title and title.strip():
        parts.append(f"Lecture: {title.strip()}.")
    terms = ", ".join(
        t.strip()
        for src in (global_vocabulary, vocabulary)
        if src
        for t in src.split(",")
        if t.strip()
    )
    if terms:
        parts.append(f"Terms: {terms}.")
    return " ".join(parts)[:_PROMPT_MAX_CHARS]


def set_session_prompt(session_id: str, prompt: str) -> None:
    if prompt:
        _session_prompts[session_id] = prompt
    else:
        _session_prompts.pop(session_id, None)


def _recent_for(session_id: str | None) -> deque[str]:
    with _recent_lock:
        return _recent_segments.setdefault(session_id or "_default", deque(maxlen=_DEDUP_WINDOW))


def reset_session(session_id: str | None) -> None:
    with _recent_lock:
        _recent_segments.pop(session_id or "_default", None)


def _is_repetition_loop(text: str) -> bool:
    clauses = [c.strip() for c in re.split(r"[.!?,;]+", text.lower()) if c.strip()]
    if len(clauses) >= 4 and len(set(clauses)) / len(clauses) < 0.5:
        return True
    words = _normalize(text).split()
    if len(words) >= 12:
        for n in (6, 8):
            ngrams = Counter(" ".join(words[i : i + n]) for i in range(len(words) - n + 1))
            if ngrams.most_common(1)[0][1] > 2:
                return True
    return False


def _is_recent_duplicate(norm: str, recent: deque[str]) -> bool:
    is_long = len(norm.split()) >= _MIN_DEDUP_WORDS
    for prev in recent:
        if prev == norm or (is_long and norm in prev):
            return True
    return False


def get_whisper_model():
    """Load local faster-whisper model on first use if available."""
    global _model
    if _model is None:
        try:
            from faster_whisper import WhisperModel
            logger.info("Loading local Whisper model: %s", settings.whisper_model)
            _model = WhisperModel(
                settings.whisper_model,
                device="cpu",
                compute_type="int8",
            )
            logger.info("Local Whisper model loaded successfully")
        except Exception as e:
            logger.warning("Could not load local faster-whisper model (%s)", e)
            _model = None
    return _model


def decode_webm_to_wav(webm_data: bytes, output_path: str) -> bool:
    """Convert WebM bytes to a 16 kHz mono PCM WAV file via ffmpeg."""
    with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as tmp_webm:
        tmp_webm.write(webm_data)
        tmp_webm_path = tmp_webm.name

    try:
        result = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                tmp_webm_path,
                "-ar",
                "16000",
                "-ac",
                "1",
                "-af",
                "volume=6dB",
                "-c:a",
                "pcm_s16le",
                output_path,
            ],
            capture_output=True,
            timeout=30,
        )
        return result.returncode == 0
    except Exception as e:
        logger.debug("ffmpeg conversion error: %s", e)
        return False
    finally:
        if os.path.exists(tmp_webm_path):
            os.unlink(tmp_webm_path)


def get_wav_rms(wav_path: str) -> float:
    try:
        with wave.open(wav_path, "rb") as wf:
            frames = wf.readframes(wf.getnframes())
        samples = array.array("h")
        samples.frombytes(frames)
        if not samples:
            return 0.0
        mean_sq = sum((s / 32768.0) ** 2 for s in samples) / len(samples)
        return float(math.sqrt(mean_sq))
    except Exception:
        return 0.1


def transcribe_wav_sync(wav_path: str, session_id: str | None = None) -> list[dict]:
    rms = get_wav_rms(wav_path)
    if rms < RMS_SILENCE_THRESHOLD:
        return []

    model = get_whisper_model()
    if model is None:
        return []

    language = (settings.whisper_language or "en").strip().lower()
    segments, _ = model.transcribe(
        wav_path,
        beam_size=5,
        language=None if language == "auto" else language,
        initial_prompt=_session_prompts.get(session_id or "") or None,
        vad_filter=True,
    )

    recent = _recent_for(session_id)
    results = []
    for segment in segments:
        text = segment.text.strip()
        norm = _normalize(text)
        if not norm or _is_repetition_loop(text) or _is_recent_duplicate(norm, recent):
            continue
        recent.append(norm)
        results.append({
            "ts_start": segment.start,
            "ts_end": segment.end,
            "text": text,
        })
    return results


async def transcribe_chunk(
    webm_data: bytes, session_id: str | None = None
) -> tuple[bool, bool, list[dict], str | None]:
    """Transcribe an audio chunk using Groq Whisper API (cloud) or local Whisper."""
    # 1. Try Groq Whisper API first if key configured
    if configured("groq"):
        try:
            segments = await transcribe_audio_groq(
                webm_data,
                filename="chunk.webm",
                language=settings.whisper_language,
            )
            return True, True, segments, None
        except Exception as e:
            logger.warning("Groq whisper transcription failed (%s), falling back to local", e)

    # 2. Local fallback
    loop = asyncio.get_event_loop()
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp_wav:
        wav_path = tmp_wav.name

    try:
        decode_ok = await loop.run_in_executor(
            _executor,
            decode_webm_to_wav,
            webm_data,
            wav_path,
        )
        if not decode_ok:
            return False, False, [], "Failed to decode webm to wav"

        segments = await loop.run_in_executor(
            _executor,
            transcribe_wav_sync,
            wav_path,
            session_id,
        )
        return True, True, segments, None
    except Exception as e:
        logger.exception("Transcription error")
        return True, False, [], str(e)
    finally:
        if os.path.exists(wav_path):
            os.unlink(wav_path)
