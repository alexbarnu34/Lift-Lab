"""Configuration from the environment. Keys live in .env (never committed)."""
from __future__ import annotations

import os

from dotenv import load_dotenv

DEFAULT_DEMO_EMAIL = "demo@liftlab.test"
DEFAULT_DEMO_LABEL = "Global Records (demo)"
# Hash of the demo password "liftlab-demo", made with src/dashboard/lib/password.ts (scrypt). Verified by the app at login.
DEMO_PASSWORD_HASH = (
    "scrypt$16384$8$1$a8505922b55bea4fb0be5dffcd4c678c$"
    "4877d977d2c7bf607825cb06198447889660062421597114d27f1540cf246632"
)


class MissingConfigError(RuntimeError):
    """A required setting is absent."""


def read_database_url() -> str:
    # load_dotenv does not override variables already set, so CI and Neon env vars win.
    load_dotenv()
    # Batch scripts use Neon's direct (unpooled) URL; the pooled DATABASE_URL is for the app on Vercel.
    url = os.environ.get("DIRECT_URL") or os.environ.get("DATABASE_URL")
    if not url:
        raise MissingConfigError(
            "DIRECT_URL (or DATABASE_URL) is not set. Copy the Neon connection strings into .env "
            "(see .env.example), or run with --dry-run to work without a database."
        )
    return url


def read_demo_email() -> str:
    load_dotenv()
    return os.environ.get("DEMO_LABEL_EMAIL") or DEFAULT_DEMO_EMAIL


def read_demo_password_hash() -> str:
    """Return DEMO_LABEL_PASSWORD_HASH override if set, else Job 2's scrypt hash for 'liftlab-demo'."""
    load_dotenv()
    return os.environ.get("DEMO_LABEL_PASSWORD_HASH") or DEMO_PASSWORD_HASH
