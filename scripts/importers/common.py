"""Shared parts of the importers. Standard library only.

Downloaded text is untrusted: it is only ever treated as data, all markup is
removed, and file names come from the config and chapter numbers, never from
the download.
"""
import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

USER_AGENT = "book-importer/0.1 (public-domain text import)"
DELAY = 1.5
MAX_BYTES = 20 * 1024 * 1024
BOOK_FIELDS = (
    "id", "title", "title_roman", "aliases", "author", "author_roman", "author_died",
    "translator", "translator_died", "first_published", "lang", "categories", "description",
    "source_url", "source_edition", "rights", "rights_evidence", "proofread", "text_version",
)
SCENE_BREAK = re.compile(r"^\s*(?:(?:\*|٭|•)\s*){3,}$|^\s*-{3,}\s*$")


class ImportFailed(Exception):
    pass


def fetch(url, retries=4):
    """GET a URL politely and return the body as bytes."""
    for attempt in range(retries):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                body = response.read(MAX_BYTES + 1)
            if len(body) > MAX_BYTES:
                raise ImportFailed(f"{url}: response is too large")
            time.sleep(DELAY)
            return body
        except urllib.error.HTTPError as error:
            if error.code not in (429, 503) or attempt == retries - 1:
                raise ImportFailed(f"{url}: HTTP {error.code}") from error
            time.sleep(20 * (attempt + 1))
    raise ImportFailed(f"{url}: gave up")


def rights_problems(meta, year=None):
    """The automatic public-domain filter from the spec. A filter, not legal advice."""
    year = year or date.today().year
    if meta.get("rights") != "public-domain":
        return []
    problems = []
    died = meta.get("author_died")
    if not died or died > year - 51:
        problems.append(f"author_died must be {year - 51} or earlier (is {died})")
    if meta.get("translator"):
        died = meta.get("translator_died")
        if not died or died > year - 51:
            problems.append(f"translator_died must be {year - 51} or earlier (is {died})")
    published = meta.get("first_published")
    if not published or published > year - 96:
        problems.append(f"first_published must be {year - 96} or earlier (is {published})")
    return problems


def escape_line(line):
    """Stop source text from being read as Markdown structure."""
    line = line.replace(":::", "").replace("[^", "[")
    return re.sub(r"^\s*(?:[#>]+\s*)+", "", line).strip()


def verse(lines):
    return ":::verse\n" + "\n".join(lines) + "\n:::"


def write_book(out_dir, meta, chapters, draft=False):
    """chapters is a list of (title, [markdown block, ...])."""
    missing = [f for f in BOOK_FIELDS if f not in meta]
    if missing:
        raise ImportFailed(f"book.json fields missing from the config: {', '.join(missing)}")
    problems = rights_problems(meta)
    if problems and not meta.get("rights_evidence") and not draft:
        raise ImportFailed("needs rights review: " + "; ".join(problems))
    if not chapters:
        raise ImportFailed("no chapters")
    seen = {}
    for title, blocks in chapters:
        body = "\n\n".join(blocks)
        if not title or not body.strip():
            raise ImportFailed(f"empty chapter or title: {title!r}")
        if len(body) > 300 and body in seen:
            raise ImportFailed(f"chapters {seen[body]!r} and {title!r} have the same text")
        seen[body] = title
    out = Path(out_dir)
    folder = out / "chapters"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.md"):
        old.unlink()
    width = max(2, len(str(len(chapters))))
    for number, (title, blocks) in enumerate(chapters, 1):
        title = " ".join(title.split())
        text = f"---\ntitle: {title}\n---\n\n" + "\n\n".join(blocks) + "\n"
        (folder / f"{number:0{width}}.md").write_text(text, encoding="utf-8", newline="\n")
    book = {f: meta[f] for f in BOOK_FIELDS}
    (out / "book.json").write_text(
        json.dumps(book, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def run(description, convert):
    """Command line shared by both importers."""
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("config", help="per-book JSON config")
    parser.add_argument("--out", required=True, help="folder to write the book into")
    parser.add_argument("--draft", action="store_true",
                        help="write even if the rights filter fails (for inspection only)")
    args = parser.parse_args()
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    try:
        chapters = convert(config)
        write_book(args.out, config["meta"], chapters, args.draft)
    except ImportFailed as error:
        raise SystemExit(f"error: {error}")
    total = sum(len("\n".join(blocks)) for _, blocks in chapters)
    print(f"{len(chapters)} chapters, {total} characters -> {args.out}")
