"""Incremental and comprehensive lecture notes & study aids generation for LectureMind AI.

Supports configurable note formats:
- Academic (Default): Structured concepts, definitions, examples, and action items
- Cornell: Cues/keywords, structured notes, and overarching summary
- Detailed: Comprehensive textbook-style study notes
- Executive: High-level overview, key findings, and action items

Also generates study aids:
- Multiple Choice Questions (MCQs)
- Interactive Quizzes
- Flashcards
"""

import json
import logging
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ai.providers import chunk_text, generate_text
from core.config import get_settings
from core.models import NotesVersion, Session, TranscriptSegment

logger = logging.getLogger(__name__)

# ── Note Formats & Prompts ───────────────────────────────────────────────────

ACADEMIC_PROMPT = """You are an expert academic teaching assistant creating structured lecture notes.

LANGUAGE REQUIREMENT (MANDATORY):
The lecture transcript or audio may be in Hindi, Marathi, Hinglish, Spanish, or any other language.
Regardless of the language used by the speaker, you MUST ALWAYS translate, analyze, and write all generated notes, headings, definitions, explanations, review questions, and summaries EXCLUSIVELY in clear, fluent, professional English. Never output in Hindi or Marathi script.

Transcript:
{transcript}

Extract and structure the key lecture content using the following markdown format:

## Executive Summary
- Concise 2-3 sentence overview of this lecture segment's core topic and objectives.

## Key Concepts & Theories
- **[Concept 1]**: Thorough explanation with context and significance.
- **[Concept 2]**: Thorough explanation with context and significance.

## Definitions & Terminology
- **[Term]**: Precise academic definition as stated or implied in the lecture.

## Detailed Explanations & Examples
- Specific examples, case studies, or mathematical/logical proofs mentioned by the lecturer.

## Action Items & Deadlines
- Any assignments, readings, exams, project deadlines, or tasks mentioned.

## Review & Discussion Questions
- 2-3 questions raised for deeper reflection or exam preparation.

Rules:
- Output MUST be entirely in English.
- Include ONLY sections that have relevant content in this transcript.
- Never hallucinate or infer facts not present in the lecture.
- Keep formatting clean, precise, and professional.
{focus}"""

CORNELL_PROMPT = """You are an expert academic tutor creating Cornell-style lecture notes.

LANGUAGE REQUIREMENT (MANDATORY):
The lecture transcript or audio may be in Hindi, Marathi, Hinglish, Spanish, or any other language.
Regardless of the language used by the speaker, you MUST ALWAYS translate, analyze, and write all Cornell notes, cues, and summaries EXCLUSIVELY in clear, fluent, professional English. Never output in Hindi or Marathi script.

Transcript:
{transcript}

Structure the lecture notes strictly according to the Cornell Notes System:

## Cue Column / Keywords
- **[Key Term / Question 1]**: Core question or keyword to trigger memory
- **[Key Term / Question 2]**: Core question or keyword to trigger memory

## Notes Column
- Main points, core lecture arguments, and key evidence.
- Important details, formulas, and examples concisely recorded.
- Logical groupings using bullet points.

## Summary
- A concise, high-level summary (3-4 sentences) synthesizing the entire segment.

Rules:
- Output MUST be entirely in English.
- Do not fabricate information. Rely strictly on the lecture transcript.
- Format with crisp, readable markdown.
{focus}"""

DETAILED_PROMPT = """You are a distinguished university professor and academic author writing comprehensive, publication-grade lecture notes.

LANGUAGE REQUIREMENT (MANDATORY):
The lecture transcript or audio may be in Hindi, Marathi, Hinglish, Spanish, or any other language.
Regardless of the language used by the speaker, you MUST ALWAYS translate, analyze, and write all study notes EXCLUSIVELY in clear, fluent, professional English. Never output in Hindi or Marathi script.

Transcript:
{transcript}

Your task is to write exhaustive, highly detailed textbook-style notes covering every single concept, subtopic, formula, theorem, and worked example in the lecture. DO NOT summarize briefly; provide complete technical depth so a student can master the entire topic and score full marks in university exams from these notes alone.

Structure your notes as follows:

## 1. Executive Summary & Lecture Scope
- A comprehensive, academic overview synthesizing the primary domain, motivation, and theoretical context of the entire lecture.

## 2. Comprehensive Topic-by-Topic Breakdown
For EACH topic and subtopic covered in the lecture:
### [Topic/Subtopic Title]
- **Foundational Concepts**: Thorough conceptual explanation with background, rationale, and mathematical or physical meaning.
- **Formulas, Theorems & Mathematical Formulations**: Write every single formula and equation using LaTeX formatting ($...$ for inline math and $$...$$ for block math). Define each variable, symbol, and parameter explicitly.
- **Step-by-Step Mechanisms & Procedures**: Detailed explanation of methods, algorithms, or derivation steps discussed by the instructor.

## 3. Worked Examples, Calculations & Step-by-Step Problem Walkthroughs
- Fully solve every problem, numerical example, proof, or scenario demonstrated by the lecturer with full step-by-step arithmetic and mathematical justification.
- If multiple examples were presented, detail each one thoroughly under its own sub-heading.

## 4. Academic Vocabulary, Key Terms & Definitions Index
- Complete alphabetical index of all technical terms, acronyms, and specialized nomenclature introduced in the lecture with precise definitions.

## 5. Important Exam Pitfalls & Pro-Tips
- Common student mistakes, edge cases, conditions under which formulas fail or hold, and exam tips emphasized by the lecturer.

## 6. Review & Self-Assessment Questions
- 5-8 comprehensive practice questions covering the depth of the lecture for exam preparation.

Rules:
- Output MUST be entirely in English.
- Use LaTeX ($...$ and $$...$$) for all mathematical expressions and symbols.
- Maximize information density and pedagogical clarity. Never abbreviate or skip sections.
{focus}"""

EXECUTIVE_PROMPT = """You are an executive assistant preparing an executive brief of a lecture/presentation.

LANGUAGE REQUIREMENT (MANDATORY):
The lecture transcript or audio may be in Hindi, Marathi, Hinglish, Spanish, or any other language.
Regardless of the language used by the speaker, you MUST ALWAYS write the brief EXCLUSIVELY in clear, fluent, professional English.

Transcript:
{transcript}

Provide a concise, high-impact brief:
## Overview & Core Takeaway
The single most important conclusion or theme.

## Key Insights
- Bullet points capturing the most critical points.

## Decisions, Next Steps & Deadlines
- Clear action items, deliverables, and responsibilities.
{focus}"""


FORMAT_PROMPTS = {
    "academic": ACADEMIC_PROMPT,
    "cornell": CORNELL_PROMPT,
    "detailed": DETAILED_PROMPT,
    "executive": EXECUTIVE_PROMPT,
}

EXTRACT_PROMPT_TEMPLATE = ACADEMIC_PROMPT

FOCUS_TEMPLATE = "\n- Priority Focus requested by student: {focus}. Emphasize every detail related to this."

# Fallback note generator when no AI keys are configured
def extract_heuristic_notes(transcript: str, note_format: str = "academic") -> str:
    """Pattern-based extraction when no API key is available."""
    sentences = [s.strip() for s in re.split(r"[.!?]+", transcript) if len(s.strip()) > 15]

    definitions: list[str] = []
    examples: list[str] = []
    actions: list[str] = []
    questions: list[str] = []
    general: list[str] = []

    for s in sentences:
        sl = s.lower()
        if re.search(r"\b(is defined as|means|refers to|is called|denotes)\b", sl):
            definitions.append(f"- {s}")
        elif re.search(r"\b(for example|such as|for instance|illustrates)\b", sl):
            examples.append(f"- {s}")
        elif re.search(r"\b(assignment|homework|due|deadline|exam|quiz|submit|project)\b", sl):
            actions.append(f"- {s}")
        elif re.search(r"\b(why|how does|what is|when does)\b.*\?", sl):
            questions.append(f"- {s}")
        elif len(general) < 8:
            general.append(f"- {s}")

    parts = ["## Executive Summary\n- Automated summary extracted from lecture transcript segments."]
    if general:
        parts.append("## Key Concepts\n" + "\n".join(general[:6]))
    if definitions:
        parts.append("## Definitions\n" + "\n".join(definitions[:6]))
    if examples:
        parts.append("## Examples\n" + "\n".join(examples[:5]))
    if actions:
        parts.append("## Action Items & Deadlines\n" + "\n".join(actions[:5]))
    if questions:
        parts.append("## Review Questions\n" + "\n".join(questions[:4]))

    return "\n\n".join(parts)


def merge_notes(existing: str, new_extraction: str) -> str:
    """Merge new extracted notes into existing notes preserving section hierarchy."""
    if not new_extraction or not new_extraction.strip():
        return existing
    if not existing or not existing.strip():
        return new_extraction

    section_re = re.compile(r"^(#{1,3}\s+.+)$", re.MULTILINE)

    def parse_sections(text: str) -> dict[str, list[str]]:
        result: dict[str, list[str]] = {}
        curr = "__preamble__"
        for line in text.splitlines():
            if section_re.match(line):
                curr = line.strip()
                result.setdefault(curr, [])
            else:
                result.setdefault(curr, []).append(line)
        return result

    existing_secs = parse_sections(existing)
    new_secs = parse_sections(new_extraction)

    for heading, lines in new_secs.items():
        if heading == "__preamble__":
            continue
        cleaned = [ln for ln in lines if ln.strip()]
        if not cleaned:
            continue
        if heading in existing_secs:
            curr_lines = existing_secs[heading]
            seen = {re.sub(r"\W+", " ", ln.lower()).strip() for ln in curr_lines}
            fresh = [ln for ln in cleaned if re.sub(r"\W+", " ", ln.lower()).strip() not in seen]
            if fresh:
                curr_lines.extend([""] + fresh)
        else:
            existing_secs[heading] = cleaned

    parts = []
    for heading, lines in existing_secs.items():
        if heading == "__preamble__":
            pre = "\n".join(lines).strip()
            if pre:
                parts.append(pre)
            continue
        body = "\n".join(lines).strip()
        parts.append(f"{heading}\n{body}" if body else heading)

    return "\n\n".join(parts)


async def extract_notes(
    transcript: str,
    focus: str | None = None,
    note_format: str = "academic",
    system_prompt: str | None = None,
) -> str:
    """Extract structured lecture notes using the configured AI provider (Gemini/Groq)."""
    settings = get_settings()
    template = FORMAT_PROMPTS.get(note_format.lower(), ACADEMIC_PROMPT)
    focus_str = FOCUS_TEMPLATE.format(focus=focus.strip()) if focus and focus.strip() else ""
    prompt = template.format(transcript=transcript, focus=focus_str)
    sys_prompt = system_prompt or settings.custom_system_prompt or "You are an expert university professor and academic author."

    try:
        res = await generate_text(prompt, system_prompt=sys_prompt, max_tokens=8192, temperature=0.2)
        return res.text
    except Exception as e:
        logger.warning("AI notes extraction failed: %s, using heuristic fallback", e)
        return extract_heuristic_notes(transcript, note_format)


async def generate_notes_for_session(
    db: AsyncSession,
    session_id: str,
    broadcast_callback=None,
    fresh: bool = False,
) -> NotesVersion | None:
    """Incremental notes pass for a lecture session."""
    session_res = await db.execute(select(Session).where(Session.id == session_id))
    session = session_res.scalar_one_or_none()
    if not session:
        return None

    query = select(TranscriptSegment).where(TranscriptSegment.session_id == session_id)
    if not fresh and session.last_summarized_segment_id:
        last_seg = await db.get(TranscriptSegment, session.last_summarized_segment_id)
        if last_seg:
            query = query.where(TranscriptSegment.created_at > last_seg.created_at)

    query = query.order_by(TranscriptSegment.chunk_index, TranscriptSegment.ts_start)
    segs = (await db.execute(query)).scalars().all()

    if not segs:
        return None

    latest_notes_res = await db.execute(
        select(NotesVersion)
        .where(NotesVersion.session_id == session_id)
        .order_by(NotesVersion.version.desc())
        .limit(1)
    )
    latest_notes = latest_notes_res.scalar_one_or_none()
    current_notes = "" if fresh else (latest_notes.notes_md if latest_notes else "")

    note_format = session.note_format or "academic"
    transcript_text = " ".join(s.text for s in segs)

    # For long lectures under model context limits (up to 80,000 characters), process in one
    # unified pass to prevent deduplication drop-off and retain full mathematical depth.
    if fresh or not current_notes:
        if len(transcript_text) <= 80000:
            merged_notes = await extract_notes(transcript_text, session.notes_focus, note_format)
        else:
            chunks = chunk_text(transcript_text, max_chars=32000, overlap=1000)
            merged_notes = ""
            for chunk in chunks:
                extracted = await extract_notes(chunk, session.notes_focus, note_format)
                merged_notes = merge_notes(merged_notes, extracted)
    else:
        chunks = chunk_text(transcript_text, max_chars=24000, overlap=800)
        merged_notes = current_notes
        for chunk in chunks:
            extracted = await extract_notes(chunk, session.notes_focus, note_format)
            merged_notes = merge_notes(merged_notes, extracted)

    new_version = (latest_notes.version + 1) if latest_notes else 1
    notes_version = NotesVersion(
        session_id=session_id,
        version=new_version,
        notes_md=merged_notes,
        note_format=note_format,
    )
    db.add(notes_version)

    session.last_notes_version = new_version
    session.last_summarized_segment_id = segs[-1].id

    await db.commit()
    await db.refresh(notes_version)

    if broadcast_callback:
        await broadcast_callback(
            session_id,
            {
                "type": "notes_update",
                "notes_md": merged_notes,
                "version": new_version,
            },
        )

    return notes_version


async def regenerate_notes_for_session(
    db: AsyncSession,
    session_id: str,
    broadcast_callback=None,
    new_format: str | None = None,
) -> NotesVersion | None:
    """Regenerate lecture notes from the entire transcript from scratch."""
    session = await db.get(Session, session_id)
    if not session:
        return None
    if new_format:
        session.note_format = new_format
    session.last_summarized_segment_id = None
    await db.commit()
    return await generate_notes_for_session(db, session_id, broadcast_callback, fresh=True)


# ── Study Aids Generation: MCQs, Quizzes, Flashcards ────────────────────────


STUDY_PROMPT = """You are an academic educator creating study materials based on lecture content.

LANGUAGE REQUIREMENT (MANDATORY):
Regardless of whether the lecture notes or transcript are in Hindi, Marathi, Hinglish, Spanish, or any other language, ALL questions, options, answers, explanations, and flashcards MUST be written exclusively in clear, professional English. Never output in Hindi or Marathi script.

Lecture Notes:
{notes}


Lecture Transcript Snippet:
{transcript}

Task: Generate {count} high-quality {material_type_label} based strictly on the lecture materials.
Return ONLY valid JSON with no markdown backticks, no markdown codeblocks, and no extra commentary.

Format for "mcq":
[
  {{
    "id": 1,
    "question": "What is the primary function of ...?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "answer": "Option A",
    "explanation": "Because in the lecture it was stated that..."
  }}
]

Format for "quiz":
[
  {{
    "id": 1,
    "question": "Explain how ... works.",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "answer": "Option B",
    "explanation": "Option B is correct because..."
  }}
]

Format for "flashcard":
[
  {{
    "id": 1,
    "front": "Term or Concept Name",
    "back": "Clear definition, explanation, or key formula.",
    "hint": "Brief memory trigger"
  }}
]

Strictly generate the requested JSON array:"""


def parse_study_json(raw: str) -> list[dict[str, Any]]:
    """Resilient JSON parser for AI-generated study materials that handles LaTeX and escapes."""
    raw = raw.strip()
    # Strip markdown codeblocks
    if "```" in raw:
        match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", raw)
        if match:
            raw = match.group(1).strip()
        else:
            raw = re.sub(r"^```(?:json)?\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)

    # Find candidate JSON array
    m = re.search(r"\[[\s\S]*\]", raw)
    candidate = m.group(0) if m else raw

    # Escape unescaped backslashes common in mathematical LaTeX (e.g., \frac, \times, \alpha)
    candidate = re.sub(r'\\(?![\\"/bfnrtu])', r'\\\\', candidate)

    try:
        data = json.loads(candidate, strict=False)
        if isinstance(data, list) and len(data) > 0:
            return data
    except Exception:
        pass

    # Fallback: extract individual JSON objects { ... }
    extracted_objects: list[dict[str, Any]] = []
    for obj_match in re.finditer(r"\{[^{}]*\}", raw):
        obj_text = obj_match.group(0)
        obj_text = re.sub(r'\\(?![\\"/bfnrtu])', r'\\\\', obj_text)
        try:
            obj = json.loads(obj_text, strict=False)
            if isinstance(obj, dict):
                extracted_objects.append(obj)
        except Exception:
            continue

    if extracted_objects:
        return extracted_objects

    raise ValueError("No valid JSON array or objects found in model response.")


async def generate_study_material(
    transcript: str,
    notes: str,
    material_type: str = "mcq",
    count: int = 5,
) -> list[dict[str, Any]]:
    """Generate MCQs, quizzes, or flashcards using Gemini or Groq."""
    material_type = material_type.lower()
    label = {
        "mcq": "Multiple Choice Questions",
        "quiz": "Interactive Quiz Questions",
        "flashcard": "Concept Flashcards",
    }.get(material_type, "Multiple Choice Questions")

    prompt = STUDY_PROMPT.format(
        notes=notes[:16000],
        transcript=transcript[:12000],
        count=count,
        material_type_label=label,
    )

    try:
        res = await generate_text(
            prompt,
            max_tokens=4096,
            temperature=0.2,
            response_mime_type="application/json",
        )
        data = parse_study_json(res.text)
        if isinstance(data, list) and len(data) > 0:
            return data
    except Exception as e:
        logger.warning("Study material generation with AI failed (%s); generating structured fallback", e)

    # Robust heuristic fallback using actual lecture content
    items = []
    content = (notes or transcript or "").strip()

    # Extract terms and explanations from markdown headings and bolded items
    extracted_pairs: list[tuple[str, str]] = []
    for line in content.splitlines():
        line = line.strip()
        # Pattern 1: - **Term**: Definition
        m = re.match(r"[-*]\s*\*\*(.+?)\*\*:\s*(.+)", line)
        if m:
            extracted_pairs.append((m.group(1).strip(), m.group(2).strip()))
            continue
        # Pattern 2: ### Topic Name
        m2 = re.match(r"^#{2,4}\s+(.+)", line)
        if m2 and not any(w in m2.group(1).lower() for w in ("summary", "takeaway", "question", "pitfall")):
            extracted_pairs.append((m2.group(1).strip(), "Core academic subject covered in this lecture."))

    if not extracted_pairs:
        extracted_pairs = [
            ("Core Lecture Concept", "Fundamental principle and definitions covered by the instructor."),
            ("Theoretical Formulation", "Mathematical rules, formulas, and methodologies explained in the session."),
            ("Applied Methodology", "Problem-solving procedures and analytical examples demonstrated."),
        ]

    for i in range(count):
        pair_idx = i % len(extracted_pairs)
        term, desc = extracted_pairs[pair_idx]
        term_label = f"{term} (Part {i // len(extracted_pairs) + 1})" if i >= len(extracted_pairs) else term

        if material_type in ("mcq", "quiz"):
            # Pick a distractor from another pair if available
            other_desc = extracted_pairs[(pair_idx + 1) % len(extracted_pairs)][1]
            items.append({
                "id": i + 1,
                "question": f"Which statement best describes '{term_label}' based on the lecture?",
                "options": [
                    desc,
                    f"It contradicts {other_desc[:60]}...",
                    f"A theoretical concept not examined in this lecture.",
                    f"None of the above.",
                ],
                "answer": desc,
                "explanation": f"In this lecture, {term_label} is defined as: {desc}",
            })
        else:  # flashcard
            items.append({
                "id": i + 1,
                "front": term_label,
                "back": desc,
                "hint": f"Key concept from {term_label}",
            })

    return items
