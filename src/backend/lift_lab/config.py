"""Configuration from the environment. Keys live in .env (never committed)."""
import os

from dotenv import load_dotenv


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
