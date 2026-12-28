# LectureMind AI — Technical Architecture, AI Engineering & Safety Report

**Project Title:** LectureMind AI: An Intelligent Multi-Modal Platform for Lecture Transcription, Academic Notes Synthesis, and Interactive Learning  
**Project Classification:** University Academic Mini-Project / Engineering Capstone  
**Target Submission:** Department of Computer Science & Engineering  
**Version:** 2.0.0 (Production Release)  

---

## Executive Summary

**LectureMind AI** is a production-grade, multi-user SaaS platform engineered to solve core learning bottlenecks in higher education. During university lectures, students struggle to simultaneously listen, comprehend complex theoretical concepts, and transcribe comprehensive notes—especially in multilingual classrooms where instructors alternate between English, Hindi, Marathi, and Hinglish.

LectureMind AI solves this by ingesting multi-source audio (live microphone recordings, system tab audio, pre-recorded audio files, and YouTube lectures), executing cross-lingual speech-to-text transcription with automatic English translation, synthesizing publication-grade academic notes in multiple pedagogy-backed formats (Detailed, Cornell, Academic, Executive), and dynamically generating interactive study suites (practice MCQs, self-scoring quizzes, and 3D concept flashcards).

The system is architected around strict data privacy boundaries, multi-tenant isolation, defense-in-depth safety controls, and zero client-side credential exposure, and is engineered for instant serverless deployment on Vercel backed by scalable cloud databases.

---

## 1. System Architecture & Component Design

The platform is designed around a decoupled, asynchronous client-server architecture:

```mermaid
flowchart TD
    subgraph Client["Frontend Client (React 19 + Vite)"]
        UI["Modern Obsidian SaaS UI"]
        AudioRec["Web Audio API / MediaRecorder (5s Chunks)"]
        MathRender["KaTeX Math Rendering ($...$ & $$...$$)"]
        StudyApp["Study Suite & Flashcards Engine"]
    end

    subgraph Server["Backend API Gateway (FastAPI Async)"]
        Router["REST & WebSocket Endpoints"]
        AuthMid["PBKDF2 Auth & Session Middleware"]
        RateLimiter["Token Bucket Rate Limiter"]
    end

    subgraph AIEngine["AI Orchestration Subsystem"]
        STT["Dual Speech-to-Text Pipeline (Groq Whisper + Gemini Audio)"]
        NotesGen["Academic Notes Synthesizer (8k Token Context)"]
        StudyGen["Study Aids & JSON Repair Parser"]
        VisionRAG["Multimodal Slide & RAG Chat Engine"]
    end

    subgraph StorageLayer["Persistence & Storage Layer"]
        DB[(PostgreSQL / SQLite via Async SQLAlchemy)]
        CloudStorage[(S3 / Cloudflare R2 Audio & Slide Storage)]
    end

    UI --> Router
    AudioRec -->|WebSocket /ws/session| Router
    Router --> AuthMid
    AuthMid --> RateLimiter
    RateLimiter --> AIEngine
    AIEngine --> DB
    Router --> DB
    Router --> CloudStorage
```

### 1.1 Frontend Layer (Single-Page Application)
- **Framework:** React 19 with Vite 8.
- **Styling Architecture:** Custom Obsidian/Graphite theme (`#0d0d0f`, `#18181b`, `#27272a`) inspired by OpenAI's clean productivity aesthetic.
- **Mathematical Typography:** Integrated `remark-math`, `rehype-katex`, and `katex` rendering pipeline supporting inline formulas (`$...$`) and display equation blocks (`$$...$$`).
- **Audio Capture Subsystem:** Web Audio API with `MediaStreamRecorder`, capturing dual microphone and browser tab audio (Zoom, Google Meet, YouTube) in 5-second WebM opus chunks.

### 1.2 Backend API & Realtime Layer
- **Framework:** FastAPI with Python 3.10+ async runtime.
- **Realtime Protocols:** Full-duplex WebSockets (`/ws/session/{session_id}`) for streaming speech deltas and notes updates.
- **Worker Concurrency:** AsyncIO event loops coupled with `concurrent.futures.ThreadPoolExecutor` for non-blocking disk and network I/O.

### 1.3 Persistence & External Storage Layer
- **ORM:** SQLAlchemy Async Engine with declarative models (`User`, `Session`, `TranscriptSegment`, `NotesVersion`, `StudyMaterial`, `ChatMessage`, `DocumentUpload`).
- **Development Environment:** SQLite via `aiosqlite` (`sqlite+aiosqlite:///lecturemind.db`) for instant zero-dependency local runs.
- **Production Environment:** PostgreSQL via `asyncpg` (tested with Neon Serverless, Supabase, and AWS RDS) for persistent serverless runs.
- **Object Storage:** Amazon S3 / Cloudflare R2 / MinIO API for storing lecture audio files, slides, and generated PDF exports.

---

## 2. Artificial Intelligence Engineering

To guarantee predictable latency, cost-efficiency, and institutional compliance, LectureMind AI supports **strictly two enterprise AI providers**:
1. **Google Gemini API (Primary):** `gemini-3.5-flash`, `gemini-flash-latest`, `gemini-3.5-flash-lite`, and `gemini-3.8-flash`.
2. **Groq API (Alternative):** `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, and `whisper-large-v3`.

### 2.1 Dual-Cascade Audio Transcription Subsystem
Lectures often contain long audio streams that exceed serverless timeout limits. LectureMind AI utilizes a dual-cascade strategy:
1. **Primary Cloud Transcriber (Groq Whisper):** Audio files and live WebM chunks are transmitted to Groq's `whisper-large-v3` API using `/audio/translations`. Groq transcribes at ~15x realtime speed (~2 seconds for minutes of audio), comfortably fitting within serverless execution budgets.
2. **Multimodal Audio Fallback (Google Gemini):** If Groq encounters rate limits (HTTP 429) or payload limits (25MB), the system seamlessly fails over to Gemini multimodal audio (`gemini-3.5-flash`), sending base64 audio directly to Google's neural speech processors.
3. **Local Offline Engine (faster-whisper CPU):** For offline installations, the system preserves local `faster-whisper` running on CPU (`int8` quantization) with VAD (Voice Activity Detection) filtering and RMS silence detection.

### 2.2 Cross-Lingual Academic Translation Engine
In bilingual lecture environments, instructors explain definitions, formulas, and examples in vernacular languages (Hindi, Marathi, Hinglish, Spanish).
- **Mandatory Translation Directives:** Every LLM system prompt enforces a zero-tolerance language constraint:
  > *"Regardless of whether the spoken audio or transcript is in Hindi, Marathi, Hinglish, or any other language, you MUST ALWAYS translate, analyze, and synthesize all generated notes, definitions, worked examples, and review questions EXCLUSIVELY in clear, professional English."*
- Raw vernacular transcripts are translated into crisp academic prose without dropping technical context.

### 2.3 Comprehensive Academic Note Synthesizer
Rather than generating shallow summaries, LectureMind AI synthesizes full chapter-length university study guides:
- **Detailed Format:**
  1. *Executive Summary & Lecture Scope*
  2. *Topic-by-Topic Breakdown* (with mathematical foundations, mechanisms, and variable definitions)
  3. *Worked Examples & Step-by-Step Problem Walkthroughs* (every calculation solved completely)
  4. *Academic Vocabulary & Key Terms Index*
  5. *Important Exam Pitfalls & Pro-Tips*
  6. *Review & Self-Assessment Questions*
- **Cornell Notes System:** Cue column keywords, structured lecture body, and an overarching 4-sentence synthesis summary.
- **Large Context Utilization:** Lectures up to 80,000 characters (~40–60 minutes) are analyzed in a single unified prompt to prevent loss of continuity, with token output ceilings configured to `8,192` tokens.

### 2.4 Resilient Study Material Generation & JSON Grammar Repair
Study aids (MCQs, interactive tests, flashcards) require strict JSON arrays. When models generate mathematical expressions containing LaTeX backslashes (`\frac{a}{b}`, `\times`, `\alpha`), standard Python `json.loads()` often fails with `Invalid \escape` or `Unterminated string` errors.
LectureMind AI resolves this with a multi-layered parser:
1. Enforces `"responseMimeType": "application/json"` on Gemini calls to leverage Google's constrained grammar decoding.
2. Applies a regex sanitizer `re.sub(r'\\(?![\\"/bfnrtu])', r'\\\\', text)` that repairs unescaped LaTeX backslashes without corrupting valid JSON escape sequences.
3. Employs an object-level fallback extractor `re.finditer(r"\{[^{}]*\}", raw)` to recover valid questions even if the outer array was truncated.
4. Provides a context-aware fallback extractor that generates relevant questions from actual bolded terms in the lecture text if all upstream APIs are unavailable.

---

## 3. Safety, Security & Privacy Engineering

Safety and privacy are fundamental pillars of LectureMind AI. The platform enforces defense-in-depth protection across all application tiers:

### 3.1 Multi-Tenant Isolation & Row-Level Authorization
- Every lecture session, transcript segment, note version, study material set, and uploaded slide is strictly bound to a `user_id` foreign key.
- API dependencies (`current_user`, `session_access`, `session_writer`) verify session ownership on **every single request**:
  ```python
  # Row-level ownership enforcement
  stmt = select(Session).where(Session.id == session_id, Session.user_id == user.id)
  ```
- Users are completely isolated; Student A cannot access, query, view, or export lectures belonging to Student B.

### 3.2 Zero-Trust Credential Security (No Client Key Exposure)
- **Problem in naive apps:** Many prototypes pass the user's OpenAI or Gemini API key from the browser `localStorage` to client-side SDKs, exposing credentials to browser extensions, XSS attacks, and network inspection.
- **LectureMind AI Solution:** API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`) are stored strictly on the server (in environment variables or encrypted server-side settings). Keys are never returned in full to the client—only masked previews (e.g., `AQ.Ab8...`) are displayed in the admin UI. All LLM calls are proxied server-side.

### 3.3 Cryptographic Password Hashing & Session Integrity
- Passwords are encrypted using **PBKDF2 with SHA-256** and a 16-byte random salt across 100,000 iterations.
- Authentication tokens are signed using a 256-bit cryptographically secure server secret key (`SECRET_KEY`).
- Cookies use `HttpOnly`, `SameSite=Lax`, and `Secure` attributes to prevent session hijacking and cross-site scripting vulnerabilities.

### 3.4 Anti-Hallucination & Prompt Injection Defenses
- Academic integrity demands that lecture notes never invent facts. Prompts strictly prohibit hallucination:
  > *"Never hallucinate or infer facts not present in the lecture. If a topic was not covered in the audio or slides, state explicitly that it was omitted."*
- User-supplied inputs (lecture titles, focus terms, chat questions) are sanitized and wrapped in delimited prompt blocks to prevent prompt injection attacks.

### 3.5 DoS Mitigation & Token-Bucket Rate Limiting
- Built-in rate limiting restricts abusive API calls:
  - Chat: 40 queries/minute
  - Image Vision: 15 analyses/minute
  - File Uploads: 20 uploads/minute
- File upload handlers enforce strict MIME validation and payload limits (50MB maximum upload ceiling) to prevent server disk exhaustion.

---

## 4. Vercel Serverless Deployment Architecture

LectureMind AI is designed for single-repository serverless deployment on Vercel:

```mermaid
flowchart LR
    VercelEdge["Vercel Edge Gateway"] --> StaticFrontend["Static Frontend (/dist)"]
    VercelEdge --> ServerlessAPI["Python Serverless Function (api/index.py)"]
    ServerlessAPI --> CloudGemini["Google Gemini Cloud"]
    ServerlessAPI --> CloudGroq["Groq Cloud Whisper"]
    ServerlessAPI --> NeonPostgres[("Neon / Supabase PostgreSQL")]
```

### 4.1 Serverless Optimizations
1. **Stateless API Gateway (`api/index.py`):** Wraps the FastAPI application inside an ASGI serverless handler.
2. **Static Asset Offloading:** The compiled React SPA (`app/ui_frontend/dist`) is served directly from Vercel's global CDN Edge network with aggressive caching headers.
3. **Execution Limit Compliance:** By delegating speech recognition to Groq Whisper and Gemini Cloud rather than running heavy PyTorch weights on serverless workers, execution times drop from 60+ seconds to ~2 seconds, well within Vercel's 15–30 second serverless timeout limits.
4. **Database Decoupling:** Uses external connection-pooled PostgreSQL (Neon, Supabase, or AWS Aurora Serverless) configured via `DATABASE_URL`.

---

## 5. Verification & Testing Results

The codebase includes an extensive Pytest test suite covering authentication, note generation, mathematical parsing, API routing, and settings persistence:

| Test Suite | File | Test Cases | Result |
|---|---|---|---|
| **Notes & Merging** | `test_notes.py` | Markdown merging, deduplication, heuristic extraction, format registration | **7 Passed** (0.71s) |
| **LaTeX JSON Parser** | `test_notes.py` | Escaped backslash repair (`\frac`, `\times`), loose object recovery | **Passed** |
| **Authentication** | `test_auth.py` | Password hashing, session cookies, registration toggles, tenant isolation | **4 Passed** (1.33s) |
| **Settings Store** | `test_settings_store.py` | Environment variable precedence, key masking, runtime overrides | **4 Passed** (0.35s) |
| **Frontend Compilation** | `npm run build` | Vite 8 bundling, KaTeX font bundling, zero lint/syntax warnings | **Built in 398ms** |

---

## 6. Academic Submission Summary & Contributors

- **Project Name:** LectureMind AI
- **Core Technology Stack:** Python 3.10+, FastAPI, SQLAlchemy Async, React 19, Vite, KaTeX, ReportLab, Google Gemini API, Groq Cloud API.
- **Key Deliverables:** Fully functional multi-user web application, REST/WebSocket API, automated study suite, PDF export engine, and test suites.
- **Repository License:** Academic Open Source License.
