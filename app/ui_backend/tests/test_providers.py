"""Test LectureMind AI provider functionality and error handling."""

from ai import providers as p


def test_active_provider_selection(monkeypatch):
    monkeypatch.setattr(p, "configured", lambda name: name == "gemini")
    assert p.active_provider() == "gemini"

    monkeypatch.setattr(p, "configured", lambda name: name == "groq")
    assert p.active_provider() == "groq"


def test_describe_failure_is_human():
    assert "quota" in p.describe_failure(Exception("429 RESOURCE_EXHAUSTED quota")).lower()
    assert "key" in p.describe_failure(Exception("401 invalid api key")).lower()
    assert "overloaded" in p.describe_failure(Exception("503 server overloaded")).lower()


def test_chunk_text():
    short_text = "This is a brief lecture segment."
    chunks = p.chunk_text(short_text, max_chars=100)
    assert len(chunks) == 1
    assert chunks[0] == short_text

    long_text = "\n\n".join([f"Paragraph {i}: detailed academic content here." for i in range(50)])
    chunks = p.chunk_text(long_text, max_chars=200, overlap=30)
    assert len(chunks) > 1
