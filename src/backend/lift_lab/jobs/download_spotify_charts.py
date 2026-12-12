"""Save authorized Spotify Charts CSV exports using Chrome's download button."""
from __future__ import annotations

import argparse
import os
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from lift_lab.jobs.import_spotify_charts import COUNTRIES, read_export

ORIGIN = "https://charts.spotify.com"
DEFAULT_START = date(2025, 12, 12)


def chart_url(country: str, day: date) -> str:
    return f"{ORIGIN}/charts/view/regional-{country.lower()}-daily/{day.isoformat()}"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", type=date.fromisoformat, default=DEFAULT_START)
    parser.add_argument("--end", type=date.fromisoformat, help="Inclusive end date. Defaults to --start.")
    parser.add_argument("--directory", type=Path, default=Path.home() / "Downloads" / "SpotifyCSV")
    parser.add_argument("--plan", action="store_true", help="List downloads without opening Chrome")
    args = parser.parse_args()
    end = args.end or args.start
    if end < args.start:
        parser.error("--end must be on or after --start")

    pending = []
    for offset in range((end - args.start).days + 1):
        day = args.start + timedelta(days=offset)
        for country in COUNTRIES:
            target = args.directory / f"regional-{country.lower()}-daily-{day}.csv"
            if target.exists():
                try:
                    read_export(target, country, day)
                except (ValueError, OSError) as exc:
                    parser.error(f"Existing CSV is invalid. Move it out of the destination before retrying: {exc}")
            else:
                pending.append((country, day, target))

    print(f"{len(pending):,} downloads pending in {args.directory.resolve()}")
    if args.plan:
        for country, day, _ in pending:
            print(chart_url(country, day))
        return
    if not pending:
        return

    try:
        from playwright.sync_api import Error as PlaywrightError, sync_playwright
    except ImportError:
        parser.error("Install Playwright with python -m pip install playwright")

    args.directory.mkdir(parents=True, exist_ok=True)
    profile_root = Path(os.environ.get("LOCALAPPDATA", Path.home()))
    with sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch_persistent_context(
                profile_root / "LiftLabSpotifyChrome",
                channel="chrome",
                headless=False,
                chromium_sandbox=True,
                accept_downloads=True,
            )
        except PlaywrightError as exc:
            message = str(exc).splitlines()[0]
            if "Opening in existing browser session" in message:
                message = "Close Chrome using the LiftLabSpotifyChrome profile, then run this command again."
            parser.exit(1, f"Could not start Chrome. {message}\n")
        try:
            page = browser.pages[0] if browser.pages else browser.new_page()
            page.goto(ORIGIN, wait_until="domcontentloaded")
            input("Sign in to Spotify Charts in the Chrome window, then press Enter here: ")
            for country, day, target in pending:
                url = chart_url(country, day)
                response = page.goto(url, wait_until="domcontentloaded", timeout=30_000)
                actual = urlsplit(page.url)
                location = f"{actual.netloc}{actual.path}"
                if actual.netloc == "accounts.spotify.com" or actual.path.startswith("/login"):
                    raise ValueError(f"{target.name}: Spotify redirected to sign-in. Finish sign-in before pressing Enter.")
                if not response or not response.ok or page.url.rstrip("/") != url:
                    status = response.status if response else "no response"
                    raise ValueError(f"{target.name}: HTTP {status} at {location}. Open {url} manually to check the chart.")
                with page.expect_download(timeout=25_000) as event:
                    page.locator('button[aria-labelledby="csv_download"]').click(timeout=15_000)
                download = event.value
                if download.suggested_filename != target.name:
                    raise ValueError(f"Expected {target.name}, got {download.suggested_filename}")
                with TemporaryDirectory(dir=args.directory) as temporary:
                    staged = Path(temporary) / target.name
                    download.save_as(staged)
                    rows = read_export(staged, country, day)
                    staged.rename(target)
                print(f"{target.name}: {len(rows)} tracks", flush=True)
                page.wait_for_timeout(1500)
        except (ValueError, OSError, PlaywrightError) as exc:
            parser.exit(1, f"Download stopped. Validated CSVs are saved. {exc}\n")
        finally:
            try:
                browser.close()
            except PlaywrightError as exc:
                if "has been closed" not in str(exc):
                    raise


if __name__ == "__main__":
    main()
