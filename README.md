# LectureMind AI

<p align="center">
  <strong>Intelligent Multi-Modal Platform for Lecture Transcription, Academic Notes Synthesis & Study Suite</strong>
</p>

<p align="center">
  <img src="app/ui_frontend/public/favicon.svg" alt="LectureMind AI" width="96" height="96" />
</p>

---

> 🎓 **Academic Submission Report:** For detailed architecture diagrams, LLM system prompt engineering, safety controls, multi-tenant isolation, and privacy compliance, see [**PROJECT_DOCUMENTATION.md**](PROJECT_DOCUMENTATION.md).  
> 🚀 **GitHub & Deployment Guide:** For step-by-step instructions to push safely to GitHub and deploy to Vercel + Neon/Supabase PostgreSQL, see [**DEPLOYMENT.md**](DEPLOYMENT.md).

---

## Key Highlights

- **Modern SaaS Interface**: OpenAI-inspired obsidian dark/light theme, sleek sidebar navigation, analytical dashboard with usage statistics, and quick action cards.
- **Multiple Lecture Input Modes**:
  - **Live Microphone & System Audio Recording**: Capture live lectures or online classes (Zoom, Google Meet, YouTube tabs) with real-time transcription.
  - **Audio File Upload**: Upload pre-recorded lectures (`MP3`, `WAV`, `M4A`, `WebM`) with automatic dual-cascade cloud transcription (Groq Whisper + Gemini Multimodal).
  - **YouTube Lecture Import**: Direct lecture transcript import and note synthesis from YouTube video URLs.
  - **Slide Upload**: Attach PDF and PPT/PPTX slides for enriched multi-modal context.
- **Cross-Lingual Auto-Translation**:
  - Automatically transcribes and translates lectures spoken in **Hindi, Marathi, Hinglish**, or Spanish into fluent, professional English notes.
- **Standardized Academic Note Formats**:
  - **Detailed (Textbook-Grade)**: Full chapter-length study guides with theoretical background, mathematical derivations, variable definitions, and step-by-step problem walkthroughs.
  - **Cornell Notes**: Memory cue column, detailed lecture notes, and overarching synthesis summary.
  - **Academic (Default)**: Concepts, definitions, and action items.
  - **Executive Summary**: Core highlights, findings, and high-yield takeaways.
- **Interactive Study Suite**:
  - **Practice MCQs**: Standardized exam-style questions with explanations.
  - **Interactive Quizzes**: Instant feedback, scoring, and correct answer breakdowns.
  - **3D Flippable Flashcards**: Spaced repetition cards with hints and shuffle mode.
- **LaTeX Mathematical Typography**:
  - Inline (`$...$`) and block (`$$...$$`) mathematical formulas rendered cleanly using KaTeX across all notes, flashcards, and quizzes.
- **One-Click PDF & Word Export**:
  - Download publication-grade lecture reports containing notes, Q&A history, and timestamped transcripts.
- **Context-Aware Lecture Q&A**: Ask targeted questions across your lectures using transcripts, notes, and slides as context.
- **Multi-User Authentication & Persistence**: Isolated user accounts, secure PBKDF2 password hashing, and user-isolated lecture workspaces.
- **Strictly Curated Cloud AI**:
  - **Google Gemini API** (`gemini-3.5-flash`, `gemini-flash-latest`) — Primary multimodal reasoning, vision, and exhaustive notes.
  - **Groq API** (`llama-3.3-70b-versatile`, `whisper-large-v3`) — High-speed inference and cloud Whisper speech-to-text.
- **Vercel Serverless Ready**: Full deployment compatibility for Vercel with single-repository structure and external PostgreSQL support.

---

## Architecture Overview

```
LectureMindAI/
├── api/                        # Vercel Serverless Gateway
│   ├── index.py                # FastAPI serverless entrypoint
│   └── requirements.txt        # Serverless Python dependencies
├── app/
│   ├── ui_backend/             # FastAPI Backend Service
│   │   ├── accounts/           # Multi-user authentication & security (PBKDF2)
│   │   ├── ai/                 # Gemini & Groq AI integrations
│   │   │   ├── providers.py    # Dual cascade (Groq Whisper + Gemini Audio)
│   │   │   ├── notes_generator.py # Formats (Detailed, Cornell) & Study Suite JSON repair
│   │   │   ├── youtube.py      # YouTube transcript extractor
│   │   │   └── transcriber.py  # Local faster-whisper CPU engine & WebSockets
│   │   ├── core/               # Database, Models & Configuration
│   │   │   ├── models.py       # User, Session, StudyMaterial, Transcripts
│   │   │   └── database.py     # SQLAlchemy async engine (Postgres / SQLite)
│   │   ├── exports/            # PDF (ReportLab) & Word (python-docx) report builders
│   │   ├── routes/             # REST endpoints (sessions, study, auth, exports)
│   │   └── main.py             # FastAPI entrypoint & static dist serving
│   └── ui_frontend/            # Modern React SaaS UI
│       ├── src/
│       │   ├── components/     # Sidebar, Dashboard, MyLectures, StudySuite, NotesPane, etc.
│       │   ├── App.jsx         # App container and view router
│       │   └── App.css         # Modern OpenAI-inspired styling & theme definitions
│       └── dist/               # Production build output
├── vercel.json                 # Vercel deployment configuration
├── requirements.txt            # Root Python dependencies for Vercel
├── DEPLOYMENT.md               # Step-by-step GitHub & Vercel deployment guide
├── PROJECT_DOCUMENTATION.md    # Technical Architecture & College Project Report
└── package.json                # Root package & build scripts
```

---

## Environment Variables

Configure these in your `.env` file (or in the Vercel dashboard):

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | Recommended | Google Gemini API key (primary AI provider, get at `aistudio.google.com`) |
| `GEMINI_MODEL` | Optional | Model identifier (defaults to `gemini-3.5-flash`) |
| `GROQ_API_KEY` | Recommended | Groq API key (powers fast cloud Whisper STT, get at `console.groq.com`) |
| `GROQ_MODEL` | Optional | Model identifier (defaults to `llama-3.3-70b-versatile`) |
| `DATABASE_URL` | Optional | PostgreSQL connection string (Neon, Supabase, Railway). Defaults to `sqlite+aiosqlite:///lecturemind.db` for zero-setup local runs. |
| `SECRET_KEY` | Recommended | Random secret string used to sign session cookies |

> **Note**: API keys can also be configured securely via the in-app **Settings** panel. Keys are stored safely on the backend and **never exposed to the client browser**.

---

## Quick Start & Local Run

### 1. Prerequisites
- Python 3.10+
- Node.js 18+ (for frontend development)

### 2. Backend & Frontend Build
Install Python dependencies and build the frontend:
```powershell
python -m pip install -r requirements.txt
cd app/ui_frontend
npm install
npm run build
cd ../..
```

Create your local `.env` from the template (never commit `.env` to GitHub):
```powershell
Copy-Item .env.example .env
```

### 3. Run Backend Server
From the repository root:
```powershell
python -m uvicorn main:app --app-dir app/ui_backend --port 8000 --reload
```

### 4. Access the Application
Open your browser and navigate to:
```
http://localhost:8000
```

1. **Sign Up / Log In**: Create an account or sign in with your credentials.
2. **Configure API Keys**: Go to **Settings** in the sidebar and enter your **Google Gemini** or **Groq** API Key.
3. **Capture a Lecture**:
   - Click **+ New Lecture** in the sidebar.
   - Choose **Live Recording**, **Upload Audio File**, or **Import YouTube Video**.
4. **Study & Export**:
   - View **Detailed** or **Cornell** notes with rendered LaTeX math equations.
   - Open **Study Suite** to practice with auto-generated **MCQs**, **Quizzes**, and **Flashcards**.
   - Click **PDF** in the workspace header or dashboard to export your study report.

---

## GitHub & Vercel Deployment

See [**DEPLOYMENT.md**](DEPLOYMENT.md) for the complete walkthrough, including pre-push `.gitignore` checks, GitHub push commands, Neon/Supabase PostgreSQL setup, and Vercel environment variables.

Quick summary:
1. Create a free serverless PostgreSQL database at [Neon](https://neon.tech) or [Supabase](https://supabase.com) and copy its connection string.
2. Push your repository to GitHub (`.gitignore` excludes `.env`, `*.db`, `node_modules/`, and `dist/`).
3. Import the repo at [vercel.com/new](https://vercel.com/new) and set `DATABASE_URL`, `SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash`, `GROQ_API_KEY`, and `GROQ_MODEL=llama-3.3-70b-versatile`.
4. Deploy — Vercel reads `vercel.json` and root `requirements.txt` automatically.

---

## Testing & Quality Assurance

Run the automated test suite:
```powershell
python -m pytest app/ui_backend/tests/test_notes.py app/ui_backend/tests/test_settings_store.py app/ui_backend/tests/test_auth.py -v
```

---

## License
MIT License. Built for students, researchers, and educators worldwide.
