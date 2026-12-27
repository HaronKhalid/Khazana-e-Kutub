#!/usr/bin/env python3
"""Check every book under books/. Standard library only.

    python scripts/validate_books.py              # checks ../books
    python scripts/validate_books.py path/to/books

The rights check is a filter, not legal advice. A book that passes can still be
under someone's copyright: a maintainer reads every pull request.

Exit status: 0 when every book passes, 1 when anything must be fixed.
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_ROOT = Path(__file__).resolve().parent.parent / "books"
SAMPLES = "_samples"

# Calendar years that must have passed, counted back from the current year.
PAKISTAN_YEARS = 51  # since the author's (and translator's) death
US_YEARS = 96  # since first publication

MAX_BOOK_JSON = 32 * 1024
MAX_CHAPTER = 300 * 1024
MAX_BOOK = 8 * 1024 * 1024

RIGHTS = ("public-domain", "cc0", "cc-by", "cc-by-sa", "permission")
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
LANG = re.compile(r"[a-z]{2,3}(?:-[A-Za-z0-9]+)*")
CHAPTER_NAME = re.compile(r"(\d{2,4})\.md")
# A "<" that a browser would read as the start of a tag or comment.
HTML_TAG = re.compile(r"<[A-Za-z/!?]")
HTML_ENTITY = re.compile(r"&(?:[A-Za-z][A-Za-z0-9]+|#\d+|#[xX][0-9A-Fa-f]+);")
# Control characters and the "replacement character" left by a broken conversion.
BAD_CHARS = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufffd]")
# Files an operating system adds by itself.
IGNORED = {".DS_Store", "Thumbs.db", "desktop.ini"}

# field: (kind, required)
FIELDS = {
    "id": ("text", True),
    "title": ("text", True),
    "title_roman": ("text", True),
    "aliases": ("list", True),
    "author": ("text", True),
    "author_roman": ("text", True),
    "author_died": ("year?", True),
    "translator": ("text?", True),
    "translator_died": ("year?", True),
    "first_published": ("year", True),
    "lang": ("text", True),
    "categories": ("list", True),
    "description": ("text", True),
    "source_url": ("text", True),
    "source_edition": ("text", True),
    "rights": ("text", True),
    "rights_evidence": ("text?", True),
    "proofread": ("bool", True),
    "text_version": ("int", True),
    "sample": ("bool", False),
}


class Report:
    def __init__(self, root: Path):
        self.root = root
        self.errors: list[tuple[str, str, str]] = []
        self.warnings: list[tuple[str, str]] = []
        self.books = 0

    @staticmethod
    def one_line(text: str) -> str:
        # Names and values come from a pull request: never let one start a new
        # output line, where GitHub would read it as a command.
        return re.sub(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]", "?", text)

    def where(self, path: Path) -> str:
        try:
            shown = (Path(self.root.name) / path.relative_to(self.root)).as_posix()
        except ValueError:
            shown = path.as_posix()
        return self.one_line(shown)

    def error(self, path: Path, problem: str, fix: str) -> None:
        self.errors.append((self.where(path), self.one_line(problem), self.one_line(fix)))

    def warn(self, path: Path, message: str) -> None:
        self.warnings.append((self.where(path), self.one_line(message)))


def read_utf8(path: Path, limit: int, report: Report) -> str | None:
    """The file's text, or None after reporting why it cannot be used."""
    try:
        size = path.stat().st_size
        if size > limit:
            report.error(path, f"file is {size // 1024} KB; the limit is {limit // 1024} KB",
                         "split it into smaller chapters, and remove anything that is not the book's text")
            return None
        data = path.read_bytes()
    except OSError as problem:
        report.error(path, f"cannot read the file ({problem.strerror})", "check that it is a normal file")
        return None
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as problem:
        line = data[: problem.start].count(b"\n") + 1
        report.error(path, f"not UTF-8 (first bad byte on line {line})",
                     'save the file again with the encoding set to "UTF-8"')
        return None
    bad = BAD_CHARS.search(text)
    if bad:
        line = text[: bad.start()].count("\n") + 1
        report.error(path, f"broken or invisible control character U+{ord(bad.group()):04X} on line {line}",
                     "delete it, or copy the text again from the source and save as UTF-8")
        return None
    return text


def check_markup(path: Path, text: str, report: Report, label: str = "") -> None:
    for number, line in enumerate(text.split("\n"), 1):
        at = label or f"line {number}"
        if HTML_TAG.search(line):
            report.error(path, f"HTML is not allowed ({at})",
                         "remove the tag; use *emphasis*, **strong**, # headings and :::verse blocks instead")
        if HTML_ENTITY.search(line):
            report.error(path, f"HTML code such as &nbsp; is not allowed ({at})",
                         "type the character itself")


def check_chapter(path: Path, report: Report) -> None:
    raw = read_utf8(path, MAX_CHAPTER, report)
    if raw is None:
        return
    text = re.sub(r"\r\n?", "\n", raw.removeprefix("\ufeff"))
    front = re.match(r"---\n(.*?)\n---\n", text, re.S)
    if not front:
        report.error(path, "no title block at the top",
                     "start the file with three lines: ---, then title: Chapter name, then ---")
        return
    title = re.search(r"^title:[ \t]*(.*)$", front.group(1), re.M)
    if not title or not title.group(1).strip().strip("\"'"):
        report.error(path, "the chapter has no title", 'add a line "title: Chapter name" between the --- lines')

    check_markup(path, text, report)
    body = text[front.end():]

    for pattern, what, fix in (
        (r"!\[[^\]\n]*\]\(", "images are not supported", "remove the image"),
        (r"(?<!!)\[[^\]\n^]*\]\([^)\n]*\)", "links are not supported", "keep the words and remove the (address)"),
        (r"^[ \t]*(```|~~~)", "code blocks are not supported", "remove the ``` lines"),
    ):
        found = re.search(pattern, body, re.M)
        if found:
            line = text[: front.end() + found.start()].count("\n") + 1
            report.error(path, f"{what} (line {line})", fix)

    # Verse blocks must open and close exactly, or the reader shows the ::: marks.
    opened = None
    lines_in_verse = 0
    first_body_line = text[: front.end()].count("\n") + 1
    for number, line in enumerate(body.split("\n"), first_body_line):
        if line.strip().startswith(":::"):
            if opened is None and line == ":::verse":
                opened, lines_in_verse = number, 0
            elif opened is not None and line == ":::":
                if not lines_in_verse:
                    report.error(path, f"empty verse block (line {opened})", "add the verse or remove the block")
                opened = None
            else:
                report.error(path, f"wrong ::: line (line {number})",
                             'open a verse with ":::verse" and close it with ":::", with no spaces')
        elif opened is not None and line.strip():
            lines_in_verse += 1
    if opened is not None:
        report.error(path, f"verse block is never closed (line {opened})", 'add a line with only ":::" after the verse')

    definition = re.compile(r"^\[\^([^\]\n]+)\]:[ \t]*(.*)$", re.M)
    defined = [m.group(1) for m in definition.finditer(body)]
    rest = definition.sub("", body)
    used = set(re.findall(r"\[\^([^\]\n]+)\]", rest))
    for key in sorted(used - set(defined)):
        report.error(path, f"footnote [^{key}] has no text", f'add a line "[^{key}]: the note"')
    for key in sorted(set(defined) - used):
        report.error(path, f"footnote [^{key}] is never used", f"put [^{key}] in the text or delete the note")
    for key in sorted({k for k in defined if defined.count(k) > 1}):
        report.error(path, f"footnote [^{key}] is written twice", "give each footnote its own number")
    for match in definition.finditer(body):
        if not match.group(2).strip():
            report.error(path, f"footnote [^{match.group(1)}] is empty", "write the note on the same line")

    words = [
        line for line in rest.split("\n")
        if line.strip() and not line.startswith(("#", ":::"))
        and not re.fullmatch(r"\s*(\*\s*\*\s*\*|---)\s*", line)
    ]
    if not words:
        report.error(path, "the chapter is empty", "add the chapter's text, or delete the file and renumber the rest")


def check_chapters(folder: Path, report: Report) -> int:
    """Checks chapters/ and returns the total size of its files."""
    chapters = folder / "chapters"
    if not chapters.is_dir() or chapters.is_symlink():
        report.error(folder, "there is no chapters folder", "add chapters/01.md, chapters/02.md and so on")
        return 0
    numbered: list[tuple[int, str]] = []
    total = 0
    for entry in sorted(chapters.iterdir()):
        if entry.name in IGNORED:
            continue
        if entry.is_symlink() or not entry.is_file():
            report.error(entry, "only normal chapter files may be here", "delete the folder or shortcut")
            continue
        total += entry.stat().st_size
        match = CHAPTER_NAME.fullmatch(entry.name)
        if not match:
            report.error(entry, "not a chapter file name", "name chapters 01.md, 02.md, 03.md and so on")
            continue
        numbered.append((int(match.group(1)), entry.name))
        check_chapter(entry, report)

    if not numbered:
        report.error(chapters, "there are no chapters", "add chapters/01.md")
        return total
    # The site sorts by file name, so the names need the same number of digits.
    if len({len(name) for _, name in numbered}) > 1:
        report.error(chapters, "chapter names have different lengths, so their order would be wrong",
                     "use the same number of digits everywhere, such as 001.md to 120.md")
    numbers = sorted(number for number, _ in numbered)
    if numbers != list(range(1, len(numbers) + 1)):
        missing = sorted(set(range(1, numbers[-1] + 1)) - set(numbers))
        problem = f"chapter numbers are not 1 to {len(numbers)}"
        if missing:
            problem += f"; missing: {', '.join(map(str, missing[:10]))}"
        report.error(chapters, problem, "rename the files to 01.md, 02.md, 03.md with no gaps or repeats")
    return total


def no_duplicate_keys(pairs):
    keys = [key for key, _ in pairs]
    repeated = sorted({key for key in keys if keys.count(key) > 1})
    if repeated:
        raise ValueError(f'the field "{repeated[0]}" is written twice')
    return dict(pairs)


def type_problem(kind: str, value, year: int) -> str | None:
    optional = kind.endswith("?")
    kind = kind.rstrip("?")
    if value is None:
        return None if optional else "cannot be null"
    or_null = " or null" if optional else ""
    if kind == "text":
        if not isinstance(value, str) or not value.strip():
            return f"must be text in quotes{or_null}"
    elif kind == "list":
        if not isinstance(value, list) or any(not isinstance(v, str) or not v.strip() for v in value):
            return 'must be a list of texts, such as ["novel"]'
    elif kind == "bool":
        if not isinstance(value, bool):
            return "must be true or false, without quotes"
    elif type(value) is not int:
        return f"must be a number without quotes{or_null}"
    elif kind == "year" and value > year:
        return f"is in the future ({value})"
    elif kind == "int" and value < 1:
        return "must be 1 or more"
    return None


def check_rights(path: Path, meta: dict, year: int, report: Report) -> None:
    rights = meta["rights"]
    evidence = (meta.get("rights_evidence") or "").strip()
    if rights == "permission":
        if not evidence:
            report.error(path, 'rights is "permission" but rights_evidence is empty',
                         "write who gave permission, when, and where the written permission can be seen")
        else:
            report.warn(path, "permission: a maintainer must check the written permission in rights_evidence")
        return
    if rights != "public-domain":
        report.warn(path, f"{rights}: a maintainer must check that source_url really grants this licence")
        return

    death_limit = year - PAKISTAN_YEARS
    publication_limit = year - US_YEARS
    reasons = []
    people = [("author", "author_died")]
    if meta.get("translator"):
        people.append(("translator", "translator_died"))
    for who, field in people:
        died = meta[field]
        if died is None:
            reasons.append(f"the {who}'s year of death is not given")
        elif died > death_limit:
            reasons.append(f"Pakistan: the {who} died in {died}; it must be {death_limit} or earlier")
    if meta["first_published"] > publication_limit:
        reasons.append(f"United States: first published in {meta['first_published']}; "
                       f"it must be {publication_limit} or earlier")
    if not reasons:
        return
    why = "; ".join(reasons)
    if evidence:
        report.warn(path, f"needs rights review ({why}). A maintainer must check rights_evidence")
    else:
        report.error(path, f"needs rights review: {why}",
                     "correct the years if they are wrong. Otherwise a maintainer must record the legal basis "
                     "in rights_evidence; without one this book cannot be added")


def check_meta(folder: Path, year: int, report: Report, ids: dict[str, str], sample: bool) -> None:
    path = folder / "book.json"
    if path.is_symlink():
        report.error(path, "book.json must be a normal file", "replace the shortcut with a real file")
        return
    text = read_utf8(path, MAX_BOOK_JSON, report)
    if text is None:
        return
    if text.startswith("\ufeff"):
        report.error(path, "the file starts with a byte order mark (BOM), which breaks the build",
                     'save it as "UTF-8", not "UTF-8 with BOM"')
        return
    try:
        meta = json.loads(text, object_pairs_hook=no_duplicate_keys)
    except json.JSONDecodeError as problem:
        report.error(path, f"not valid JSON: {problem.msg} (line {problem.lineno}, column {problem.colno})",
                     "check for a missing comma, quote or bracket on that line or the line above")
        return
    except (ValueError, RecursionError) as problem:
        report.error(path, f"not valid JSON: {problem}", "keep each field once")
        return
    if not isinstance(meta, dict):
        report.error(path, "book.json must be one object in { } brackets", "copy the example in CONTRIBUTING.md")
        return

    good = True
    for field, (kind, required) in FIELDS.items():
        if field not in meta:
            if required:
                good = False
                empty = ", or null if there is none" if kind.endswith("?") else ""
                report.error(path, f'the field "{field}" is missing', f"add it{empty}")
            continue
        problem = type_problem(kind, meta[field], year)
        if problem:
            good = False
            report.error(path, f'"{field}" {problem}', "see the example in CONTRIBUTING.md")
    for field in meta:
        if field not in FIELDS:
            report.error(path, f'unknown field "{field[:40]}"', "check the spelling, or remove it")

    for field, value in meta.items():
        for item in value if isinstance(value, list) else [value]:
            if isinstance(item, str):
                check_markup(path, item, report, label=f'in "{field[:40]}"')
                if BAD_CHARS.search(item):
                    report.error(path, f'"{field[:40]}" contains an invisible control character', "type it again")

    book_id = meta.get("id")
    if isinstance(book_id, str):
        if not SLUG.fullmatch(book_id):
            report.error(path, '"id" may only use small English letters, numbers and single hyphens',
                         'write it like "umrao-jan-ada"')
        elif book_id != folder.name:
            report.error(path, f'"id" is "{book_id}" but the folder is "{folder.name[:60]}"',
                         "make the folder name and the id the same")
        if book_id in ids:
            report.error(path, f'"id" "{book_id[:60]}" is already used by {ids[book_id]}', "choose a different id")
        else:
            ids[book_id] = report.where(path)

    lang = meta.get("lang")
    if isinstance(lang, str) and not LANG.fullmatch(lang):
        report.error(path, '"lang" is not a language code', 'use "ur" for Urdu or "en" for English')

    url = meta.get("source_url")
    if isinstance(url, str):
        try:
            parts = urlsplit(url)
            ok = parts.scheme in ("http", "https") and "." in (parts.hostname or "") and not re.search(r"\s", url)
        except ValueError:
            ok = False
        if not ok:
            report.error(path, '"source_url" is not a web address',
                         "give the full https:// address of the page the text came from")

    if "categories" in meta and meta["categories"] == []:
        report.error(path, '"categories" is empty', 'add at least one, such as ["novel"]')
    if meta.get("translator") is None and meta.get("translator_died") is not None:
        report.error(path, '"translator_died" is given but "translator" is null', "add the translator's name")

    if sample and meta.get("sample") is not True:
        report.error(path, f'books in {SAMPLES} must have "sample": true', "add it, or move the book out")
    if not sample and meta.get("sample"):
        report.error(path, f'"sample" is only for books in {SAMPLES}', 'remove the "sample" line')

    rights = meta.get("rights")
    if isinstance(rights, str) and rights not in RIGHTS:
        report.error(path, f'"rights" is "{rights[:40]}"', f"use one of: {', '.join(RIGHTS)}")
    elif good and not (sample and rights == "cc0"):
        check_rights(path, meta, year, report)


def check_book(folder: Path, year: int, report: Report, ids: dict[str, str], sample: bool) -> None:
    report.books += 1
    total = 0
    for entry in sorted(folder.iterdir()):
        if entry.name in IGNORED:
            continue
        if entry.name == "book.json" and not entry.is_dir():
            total += entry.lstat().st_size
        elif entry.name != "chapters":
            report.error(entry, "unexpected file in the book folder",
                         "keep only book.json and the chapters folder")
    if (folder / "book.json").is_file() or (folder / "book.json").is_symlink():
        check_meta(folder, year, report, ids, sample)
    else:
        report.error(folder, "there is no book.json", "add one; CONTRIBUTING.md has an example")
    total += check_chapters(folder, report)
    if total > MAX_BOOK:
        report.error(folder, f"the book is {total // (1024 * 1024)} MB; the limit is {MAX_BOOK // (1024 * 1024)} MB",
                     "keep only the book's text")


def folders(parent: Path, report: Report, fix: str):
    """The sub-folders of parent. Anything else there is an error."""
    for entry in sorted(parent.iterdir()):
        if entry.name in IGNORED:
            continue
        if entry.is_symlink():
            report.error(entry, "shortcuts (symbolic links) are not allowed", "add the real folder")
        elif not entry.is_dir():
            report.error(entry, "this file is in the wrong place", fix)
        else:
            yield entry


def validate(root: Path, year: int | None = None) -> Report:
    root = Path(root)
    year = year or datetime.date.today().year
    report = Report(root)
    if not root.is_dir():
        report.error(root, "the books folder does not exist", "run this from the repository")
        return report
    fix = "put books in books/author-name/book-name/"
    ids: dict[str, str] = {}
    for author in folders(root, report, fix):
        if author.name != SAMPLES and not SLUG.fullmatch(author.name):
            report.error(author, "author folder name has other characters",
                         'use small English letters, numbers and hyphens, such as "mirza-hadi-ruswa"')
        if (author / "book.json").exists():
            report.error(author, "the book is one folder too high, so the site would not show it", fix)
            continue
        books = list(folders(author, report, fix))
        if not books:
            report.error(author, "there is no book folder here", fix)
        for folder in books:
            check_book(folder, year, report, ids, author.name == SAMPLES)
    if not report.books and not report.errors:
        report.error(root, "no books were found", fix)
    return report


def github_escape(value: str, is_property: bool = False) -> str:
    value = value.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    return value.replace(":", "%3A").replace(",", "%2C") if is_property else value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check the books before they are added.")
    parser.add_argument("books", nargs="?", default=DEFAULT_ROOT, type=Path, help="the books folder")
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")

    report = validate(args.books)
    # On GitHub, also mark each problem on the pull request itself.
    actions = os.environ.get("GITHUB_ACTIONS") == "true"

    for where, message in report.warnings:
        print(f"REVIEW {where}\n  {message}")
        if actions:
            print(f"::warning file={github_escape(where, True)}::{github_escape(message)}")
    for where, problem, fix in report.errors:
        print(f"ERROR  {where}\n  Problem: {problem}\n  Fix:     {fix}")
        if actions:
            print(f"::error file={github_escape(where, True)}::{github_escape(f'{problem}. Fix: {fix}')}")

    if report.errors:
        print(f"\nFailed: {len(report.errors)} problem(s) to fix in {report.books} book(s).")
        return 1
    print(f"\nPassed: {report.books} book(s). This check is a filter, not legal advice.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
