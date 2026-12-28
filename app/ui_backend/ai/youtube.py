"""YouTube lecture transcript and metadata extractor for LectureMind AI.

Extracts video title and transcript across all languages (English, Hindi, Marathi, etc.)
using YouTubeTranscriptApi with resilient timedtext fallback.
"""

import json
import logging
import re
import xml.etree.ElementTree as ET
from typing import Any

import httpx

logger = logging.getLogger(__name__)

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)


def extract_video_id(url: str) -> str | None:
    """Extract 11-character YouTube video ID from various URL formats."""
    patterns = [
        r"(?:v=|\/embed\/|\/v\/|youtu\.be\/|\/shorts\/)([a-zA-Z0-9_-]{11})",
        r"^([a-zA-Z0-9_-]{11})$",
    ]
    for pattern in patterns:
        match = re.search(pattern, url.strip())
        if match:
            return match.group(1)
    return None


async def _fetch_title_oembed(video_id: str) -> str | None:
    """Fetch video title cleanly from YouTube oEmbed API."""
    try:
        oembed_url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get(oembed_url)
            if resp.status_code == 200:
                data = resp.json()
                return data.get("title")
    except Exception as e:
        logger.debug("oEmbed title fetch failed: %s", e)
    return None


async def fetch_youtube_lecture(url: str) -> dict[str, Any]:
    """Fetch video metadata and transcript from YouTube in any language.

    Supports multilingual inputs (English, Hindi, Marathi, etc.).
    Returns dict with:
    - video_id: str
    - title: str
    - language: str
    - segments: list[dict(ts_start, ts_end, text)]
    - full_text: str
    """
    video_id = extract_video_id(url)
    if not video_id:
        raise ValueError(f"Invalid YouTube URL: {url}")

    title = await _fetch_title_oembed(video_id)
    language = "en"
    segments: list[dict[str, Any]] = []

    # 1. Primary Strategy: youtube-transcript-api (supports all languages & ASR)
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        api = YouTubeTranscriptApi()
        transcript_list = api.list(video_id)

        transcript_obj = None
        # Preference: English, then Hindi, Marathi, then first available
        preferred_langs = ["en", "en-US", "en-GB", "hi", "mr"]
        for lang in preferred_langs:
            try:
                transcript_obj = transcript_list.find_transcript([lang])
                break
            except Exception:
                pass

        if not transcript_obj:
            # Fall back to whichever track is present
            transcript_obj = next(iter(transcript_list))

        language = getattr(transcript_obj, "language_code", "en")
        snippets = transcript_obj.fetch()

        for item in snippets:
            # item may be FetchedTranscriptSnippet or dict
            start = getattr(item, "start", None)
            duration = getattr(item, "duration", None)
            text = getattr(item, "text", None)

            if start is None and isinstance(item, dict):
                start = item.get("start", 0.0)
                duration = item.get("duration", 0.0)
                text = item.get("text", "")

            start = float(start or 0.0)
            duration = float(duration or 0.0)
            text = (text or "").strip()

            if text and text != "\n":
                segments.append({
                    "ts_start": round(start, 2),
                    "ts_end": round(start + duration, 2),
                    "text": text,
                })

        logger.info(
            "Extracted %d segments via YouTubeTranscriptApi (lang: %s)",
            len(segments),
            language,
        )
    except Exception as e:
        logger.warning("YouTubeTranscriptApi extraction failed (%s), falling back to timedtext: %s", type(e).__name__, e)

    # 2. Secondary Fallback: Direct timedtext parsing if needed
    if not segments:
        watch_url = f"https://www.youtube.com/watch?v={video_id}"
        headers = {
            "User-Agent": USER_AGENT,
            "Accept-Language": "en-US,en;q=0.9,hi;q=0.8,mr;q=0.7",
        }

        async with httpx.AsyncClient(headers=headers, follow_redirects=True, timeout=25.0) as client:
            resp = await client.get(watch_url)
            if resp.status_code != 200:
                raise RuntimeError(f"Could not load YouTube video page (HTTP {resp.status_code})")

            html = resp.text
            if not title:
                title_match = re.search(r"<title>(.*?)(?: - YouTube)?</title>", html, re.IGNORECASE)
                title = title_match.group(1).replace(" - YouTube", "").strip() if title_match else f"YouTube Lecture {video_id}"

            match = re.search(r"ytInitialPlayerResponse\s*=\s*({.+?});", html)
            if not match:
                match = re.search(r'var ytInitialPlayerResponse\s*=\s*({.+?});var', html)

            if match:
                try:
                    player_data = json.loads(match.group(1))
                    if not title and "videoDetails" in player_data:
                        title = player_data["videoDetails"].get("title", title)

                    captions = player_data.get("captions", {}).get("playerCaptionsTracklistRenderer", {}).get("captionTracks", [])
                    if captions:
                        track = None
                        for c in captions:
                            lang = c.get("languageCode", "").lower()
                            if lang in ("en", "en-us", "hi", "mr"):
                                track = c
                                break
                        if not track:
                            track = captions[0]

                        language = track.get("languageCode", "en")
                        caption_url = track.get("baseUrl")
                        if caption_url:
                            cap_resp = await client.get(caption_url + "&fmt=json3")
                            if cap_resp.status_code == 200 and cap_resp.text.strip():
                                try:
                                    cap_data = cap_resp.json()
                                    for event in cap_data.get("events", []):
                                        start_ms = event.get("tStartMs", 0)
                                        duration_ms = event.get("dDurationMs", 0)
                                        segs = event.get("segs", [])
                                        txt = "".join(s.get("utf8", "") for s in segs).strip()
                                        if txt and txt != "\n":
                                            segments.append({
                                                "ts_start": round(start_ms / 1000.0, 2),
                                                "ts_end": round((start_ms + duration_ms) / 1000.0, 2),
                                                "text": txt,
                                            })
                                except Exception:
                                    pass

                            # XML fallback
                            if not segments:
                                xml_resp = await client.get(caption_url)
                                xml_text = xml_resp.text.strip()
                                if xml_resp.status_code == 200 and xml_text and xml_text.startswith("<"):
                                    try:
                                        root = ET.fromstring(xml_text)
                                        for p in root.findall(".//text"):
                                            start = float(p.attrib.get("start", 0.0))
                                            dur = float(p.attrib.get("dur", 0.0))
                                            txt = (p.text or "").strip()
                                            if txt:
                                                segments.append({
                                                    "ts_start": round(start, 2),
                                                    "ts_end": round(start + dur, 2),
                                                    "text": txt,
                                                })
                                    except Exception:
                                        pass
                except Exception as e:
                    logger.debug("Fallback timedtext parse error: %s", e)

    if not segments:
        raise RuntimeError("Could not retrieve captions/transcript for this lecture. The video might not have captions enabled or is restricted.")

    if not title:
        title = f"YouTube Lecture {video_id}"

    full_text = " ".join(s["text"] for s in segments)
    return {
        "video_id": video_id,
        "title": title,
        "language": language,
        "segments": segments,
        "full_text": full_text,
    }
