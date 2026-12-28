"""Vercel Serverless Function entrypoint for LectureMind AI.

Directs incoming serverless requests to the FastAPI application.
"""

import os
import sys
from pathlib import Path

# Add ui_backend directory to sys.path so modules (core, ai, routes, accounts) resolve
root_dir = Path(__file__).resolve().parent.parent
backend_dir = root_dir / "app" / "ui_backend"

if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

# Set STATE_DIR to /tmp in serverless environment if read-only filesystem
if "STATE_DIR" not in os.environ:
    os.environ["STATE_DIR"] = "/tmp"

from main import app  # ASGI app exposed for Vercel
