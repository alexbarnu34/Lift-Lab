"""Configuration from the environment. Keys live in .env (never committed)."""
import os

from dotenv import load_dotenv


class MissingConfigError(RuntimeError):
    """A required setting is absent."""


def read_database_url() -> str:
    # load_dotenv does not override variables already set, so CI and Neon env vars win.
    load_dotenv()
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise MissingConfigError(
            "DATABASE_URL is not set. Copy the Neon connection string into .env "
            "(see .env.example), or run with --dry-run to work without a database."
        )
    return url
