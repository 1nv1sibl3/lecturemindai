"""Notes merging, de-duplication, the heuristic extractor and the focus prompt."""

from ai import notes_generator as ng


def test_merge_appends_new_sections_and_dedupes_bullets():
    existing = "## Key Concepts\n- **Strategy**: a plan\n"
    new = (
        "## Key Concepts\n- **Strategy**: a plan\n- **Tactics**: the steps\n\n"
        "## Definitions\n- **SWOT**: strengths, weaknesses…\n"
    )
    merged = ng.merge_notes(existing, new)
    assert merged.count("**Strategy**") == 1
    assert "**Tactics**" in merged
    assert "## Definitions" in merged and "**SWOT**" in merged


def test_merge_into_empty_is_identity():
    new = "## Examples\n- Apple's pricing\n"
    assert ng.merge_notes("", new).strip() == new.strip()


def test_heuristic_extractor_finds_deadlines():
    text = "Your book review is due October 5th. Remember the exam next week."
    md = ng.extract_heuristic_notes(text)
    assert "Action Items" in md or "Deadlines" in md
    assert "October 5th" in md or "due" in md.lower()


def test_focus_reaches_the_prompt():
    prompt = ng.EXTRACT_PROMPT_TEMPLATE.format(
        transcript="t", focus=ng.FOCUS_TEMPLATE.format(focus="formulas")
    )
    assert "formulas" in prompt
    plain = ng.EXTRACT_PROMPT_TEMPLATE.format(transcript="t", focus="")
    assert "Priority Focus requested" not in plain


def test_note_formats_registered():
    for fmt in ["academic", "cornell", "detailed", "executive"]:
        assert fmt in ng.FORMAT_PROMPTS
        assert len(ng.FORMAT_PROMPTS[fmt]) > 10


def test_parse_study_json_handles_latex_and_codeblocks():
    # Model returns raw markdown with LaTeX backslashes
    model_output = """```json
[
  {
    "id": 1,
    "question": "What is the formula for $a_n$?",
    "options": ["$a_n = a + (n-1)d$", "$a \\times d$", "None"],
    "answer": "$a_n = a + (n-1)d$",
    "explanation": "Formula with \\times and \\frac{a}{b} escapes."
  }
]
```"""
    parsed = ng.parse_study_json(model_output)
    assert len(parsed) == 1
    assert parsed[0]["id"] == 1
    assert "$a_n = a + (n-1)d$" in parsed[0]["options"]
    assert "explanation" in parsed[0]


def test_parse_study_json_handles_loose_objects():
    loose_output = """
    {"id": 1, "front": "Matrix", "back": "Rectangular array"}
    {"id": 2, "front": "Rank", "back": "Max linearly independent rows"}
    """
    parsed = ng.parse_study_json(loose_output)
    assert len(parsed) == 2
    assert parsed[0]["front"] == "Matrix"
    assert parsed[1]["front"] == "Rank"

