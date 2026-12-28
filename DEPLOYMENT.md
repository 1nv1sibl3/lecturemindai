# LectureMind AI — GitHub & Deployment Guide

This guide walks step-by-step through pushing **LectureMind AI** safely to GitHub, running it locally on Windows/macOS/Linux, and deploying it live on **Vercel** with a managed **PostgreSQL** database.

---

## Part 1: Pre-Push Security Checklist (Read Before Pushing to GitHub)

Never commit API keys, database passwords, or local `.db` files to a public or shared repository.

1. **Verify `.gitignore` is intact** (already configured in the repository root):
   - `.env` and `**/.env` are ignored (`.env.example` files ARE kept as safe templates).
   - `*.db`, `*.sqlite`, `*.sqlite3`, and `app/ui_backend/runtime_settings.json` are ignored.
   - `node_modules/`, `dist/`, `venv/`, `.venv/`, `__pycache__/`, `.pytest_cache/`, and `.vercel/` are ignored.
2. **Confirm no live `.env` or secret files exist in Git staging:**
   When you run `git status`, verify you only see `.env.example` files—**never** `.env` or `lecturemind.db`.
3. **Rotate keys if you ever pasted them anywhere public:**
   - Google Gemini API Key: [Google AI Studio](https://aistudio.google.com/apikey)
   - Groq API Key: [Groq Console](https://console.groq.com/keys)

---

## Part 2: Push LectureMind AI to GitHub

Open PowerShell (Windows) or Terminal (macOS/Linux) inside the `LectureMindAI` project root folder.

### Step 1 — Initialize Git & Check Files
```powershell
git init
git status
```
Check the untracked files list carefully to confirm `.env` and `*.db` do **not** appear.

### Step 2 — Commit Your Code
```powershell
git add .
git commit -m "feat: LectureMind AI platform with Gemini/Groq, Study Suite, and Vercel config"
```

### Step 3 — Create a GitHub Repository & Push
1. Go to [github.com/new](https://github.com/new) and create a new repository (e.g., `lecturemind-ai`). Leave **"Initialize with README"** unchecked.
2. Link and push from your terminal:
```powershell
git branch -M main
git remote add origin https://github.com/<your-username>/lecturemind-ai.git
git push -u origin main
```

---

## Part 3: Deploy Live to Vercel (Free Tier)

LectureMind AI is pre-configured for single-repository deployment on Vercel:
- **Frontend (`app/ui_frontend`)**: Built with Vite (`npm --prefix app/ui_frontend run build`) and served via Vercel CDN (`outputDirectory: app/ui_frontend/dist`).
- **Backend (`api/index.py` -> `app/ui_backend/main.py`)**: Runs FastAPI as a Python Serverless Function for `/api/*` and `/health`.
- **Dependencies**: Listed in root [`requirements.txt`](requirements.txt) (used by Vercel's Python builder) and [`api/requirements.txt`](api/requirements.txt).

### Step 1 — Set Up a Free Serverless Database on Vercel
Vercel serverless functions are stateless, so local SQLite files in `/tmp` reset between cold starts. Also note: **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`) is file/object storage (not a SQLite database).

From your Vercel Dashboard **Storage / Marketplace** tab, add **Neon Postgres** (recommended — free tier, zero extra code changes):
1. Connect **Neon** (or create a free DB at **[Neon](https://neon.tech)** / **[Supabase](https://supabase.com)**).
2. Vercel automatically sets `DATABASE_URL` / `POSTGRES_URL` (e.g. `postgresql://user:password@ep-xyz.us-east-1.aws.neon.tech/neondb?sslmode=require`).
   - *(LectureMind AI automatically normalizes `postgres://`, `postgresql://`, and `?sslmode=require` for `asyncpg`.)*

### Step 2 — Import & Configure Project in Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and click **Import** next to your `lecturemind-ai` GitHub repository.
2. Vercel reads [`vercel.json`](vercel.json) automatically:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm --prefix app/ui_frontend install && npm --prefix app/ui_frontend run build`
   - **Output Directory**: `app/ui_frontend/dist`
3. Open **Environment Variables** and add:

| Variable | Value / Where to Get It | Required |
|---|---|---|
| `DATABASE_URL` | Your Neon or Supabase PostgreSQL URL | **Yes (Production)** |
| `SECRET_KEY` | Generate with `python -c "import secrets; print(secrets.token_urlsafe(32))"` | **Yes** |
| `GEMINI_API_KEY` | Google AI Studio key (`aistudio.google.com`) | Recommended |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Optional |
| `GROQ_API_KEY` | Groq Console key (`console.groq.com`) — enables fast Whisper STT | Recommended |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Optional |
| `TEXT_PROVIDER` | `gemini` (or `groq`) | Optional |
| `VISION_PROVIDER` | `gemini` | Optional |
| `REGISTRATION_OPEN` | `true` | Optional |

4. Click **Deploy**.

### Step 3 — Verify Live Deployment
Once the build completes:
1. Visit `https://<your-app>.vercel.app/health` — verify `"status"` reports database connectivity cleanly.
2. Visit `https://<your-app>.vercel.app` and create your first user account.
3. Test importing a YouTube lecture or uploading a lecture audio file, generating Detailed/Cornell notes, creating Flashcards/MCQs, and exporting PDF notes.

> **Note on Live Recording vs. Serverless Limits:**
> Vercel Serverless Functions do not maintain long-lived WebSocket connections or run heavy local PyTorch/Whisper models. On Vercel, use **Upload Audio File**, **YouTube Import**, or **Slide Uploads** (powered by Groq Whisper & Google Gemini). For **live 5-second streaming microphone recording over WebSockets** and optional local CPU `faster-whisper`, run the backend locally or on a persistent container/VM host (Railway, Render, Fly.io, or Docker).

---

## Part 4: Running Locally (Development & Dry Run)

### 1. Install Backend & Frontend Dependencies
```powershell
# Backend
python -m pip install -r requirements.txt

# Frontend
cd app/ui_frontend
npm install
npm run build
cd ../..
```

### 2. Configure Local `.env`
Copy `.env.example` to `.env` (and optionally `app/ui_backend/.env`) and add your keys:
```powershell
Copy-Item .env.example .env
```
Edit `.env`:
```env
GEMINI_API_KEY=your-gemini-key
GEMINI_MODEL=gemini-3.5-flash
GROQ_API_KEY=your-groq-key
GROQ_MODEL=llama-3.3-70b-versatile
DATABASE_URL=sqlite+aiosqlite:///lecturemind.db
SECRET_KEY=replace-with-a-random-32-char-secret
```
*(Or leave API keys blank in `.env` and enter them later inside the app under **Settings -> AI Providers**.)*

### 3. Start the Server
```powershell
python -m uvicorn main:app --app-dir app/ui_backend --port 8000 --reload
```
Open **[http://localhost:8000](http://localhost:8000)** in your browser.

---

## Part 5: Running Tests Before Pushing
```powershell
python -m pytest app/ui_backend/tests/test_notes.py app/ui_backend/tests/test_settings_store.py app/ui_backend/tests/test_auth.py app/ui_backend/tests/test_providers.py app/ui_backend/tests/test_lecturemind_features.py -v
```

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Vercel build fails with `No module named 'fastapi'` | Python dependencies missing at root | Keep root `requirements.txt` committed in the repository |
| `503 Service Unavailable` or fallback notes | Missing/invalid API key or wrong model name | Set `GEMINI_API_KEY` / `GROQ_API_KEY` and use `GEMINI_MODEL=gemini-3.5-flash` |
| Logins reset after redeploy on Vercel | `SECRET_KEY` missing or SQLite used on `/tmp` | Set a persistent `SECRET_KEY` and a PostgreSQL `DATABASE_URL` |
| YouTube import fails on a video | Video has captions disabled | Download audio or upload MP3/WAV via **Upload Lecture Audio** |
