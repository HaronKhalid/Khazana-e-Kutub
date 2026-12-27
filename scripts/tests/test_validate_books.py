"""Tests for scripts/validate_books.py. All book content here is invented filler.

    python -m unittest discover -s scripts/tests -v
"""
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPTS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SCRIPTS))

import validate_books  # noqa: E402

YEAR = 2026
CHAPTER = "---\ntitle: Invented chapter\n---\n\nA made-up sentence about a blue teapot.\n"


def meta(**changes):
    book = {
        "id": "blue-teapot",
        "title": "The Blue Teapot",
        "title_roman": "The Blue Teapot",
        "aliases": [],
        "author": "A. Nobody",
        "author_roman": "A. Nobody",
        "author_died": 1900,
        "translator": None,
        "translator_died": None,
        "first_published": 1890,
        "lang": "en",
        "categories": ["test"],
        "description": "Invented filler used by the tests.",
        "source_url": "https://example.org/teapot",
        "source_edition": "Invented edition",
        "rights": "public-domain",
        "rights_evidence": None,
        "proofread": False,
        "text_version": 1,
    }
    book.update(changes)
    return book


class Base(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "books"
        self.root.mkdir()

    def book(self, data=None, chapters=None, author="a-nobody", folder="blue-teapot"):
        path = self.root / author / folder
        (path / "chapters").mkdir(parents=True)
        data = meta() if data is None else data
        raw = data if isinstance(data, bytes) else json.dumps(data, ensure_ascii=False).encode("utf-8")
        (path / "book.json").write_bytes(raw)
        for name, text in ({"01.md": CHAPTER} if chapters is None else chapters).items():
            (path / "chapters" / name).write_bytes(text if isinstance(text, bytes) else text.encode("utf-8"))
        return path

    def check(self, year=YEAR):
        return validate_books.validate(self.root, year)

    def assertPasses(self, year=YEAR):
        report = self.check(year)
        self.assertEqual(report.errors, [])
        return report

    def assertFails(self, expected, file=None, year=YEAR):
        report = self.check(year)
        matches = [e for e in report.errors if expected in e[1]]
        self.assertTrue(matches, f"no error containing {expected!r} in {report.errors}")
        for where, problem, fix in report.errors:
            self.assertTrue(where.startswith("books"), where)
            self.assertTrue(fix, problem)
        if file:
            self.assertTrue(matches[0][0].endswith(file), matches[0][0])
        return report


class GoodBooks(Base):
    def test_good_book(self):
        self.book()
        report = self.assertPasses()
        self.assertEqual(report.warnings, [])
        self.assertEqual(report.books, 1)

    def test_every_allowed_form(self):
        text = (
            "---\ntitle: باب\n---\n\n# Heading\n\nSome *light* and **strong** words, 2 < 3 & done.[^1]\n\n"
            "> An invented quotation.\n\n:::verse\nA line\n\nAnother line\n:::\n\n***\n\nThe end.\n\n"
            "[^1]: An invented note.\n"
        )
        self.book(chapters={"01.md": text, "02.md": "\ufeff" + CHAPTER.replace("\n", "\r\n")})
        self.assertPasses()

    def test_repository_books_pass(self):
        report = validate_books.validate(SCRIPTS.parent / "books", YEAR)
        self.assertEqual(report.errors, [])
        self.assertTrue((SCRIPTS.parent / "books" / "_samples" / "urdu-namoona" / "book.json").is_file())

    def test_system_files_are_ignored(self):
        path = self.book()
        (path / ".DS_Store").write_bytes(b"x")
        (path / "chapters" / "Thumbs.db").write_bytes(b"x")
        self.assertPasses()


class Schema(Base):
    def test_missing_fields(self):
        data = meta()
        del data["source_url"], data["rights"]
        self.book(data)
        self.assertFails('"source_url" is missing', "book.json")
        self.assertFails('"rights" is missing')

    def test_wrong_types(self):
        cases = {
            "title": "", "aliases": "one", "author_died": "1900", "translator": 5, "first_published": None,
            "categories": [1], "proofread": "false", "text_version": 0, "source_edition": "  ",
            "rights_evidence": "",
        }
        for field, value in cases.items():
            with self.subTest(field=field):
                shutil.rmtree(self.root, ignore_errors=True)
                self.book(meta(**{field: value}))
                self.assertFails(f'"{field}"')

    def test_true_is_not_a_year(self):
        self.book(meta(author_died=True))
        self.assertFails('"author_died"')

    def test_year_in_the_future(self):
        self.book(meta(first_published=YEAR + 1))
        self.assertFails("in the future")

    def test_unknown_field(self):
        self.book(meta(autor="x"))
        self.assertFails('unknown field "autor"')

    def test_other_field_rules(self):
        cases = [
            ({"lang": "Urdu"}, "not a language code"),
            ({"categories": []}, '"categories" is empty'),
            ({"translator_died": 1900}, '"translator" is null'),
            ({"rights": "free"}, '"rights" is "free"'),
            ({"source_url": "the internet"}, "not a web address"),
            ({"source_url": "javascript:alert(1)"}, "not a web address"),
            ({"source_url": "http://[bad"}, "not a web address"),
            ({"sample": True}, "only for books in _samples"),
            ({"description": "Hello <b>there</b>"}, "HTML is not allowed"),
            ({"id": "Blue Teapot"}, '"id" may only use'),
            ({"id": "red-teapot"}, "but the folder is"),
        ]
        for changes, expected in cases:
            with self.subTest(changes=changes):
                shutil.rmtree(self.root, ignore_errors=True)
                self.book(meta(**changes))
                self.assertFails(expected, "book.json")

    def test_duplicate_id(self):
        self.book()
        self.book(author="b-nobody")
        self.assertFails("already used by books/a-nobody/blue-teapot/book.json")

    def test_sample_needs_its_flag(self):
        self.book(author="_samples")
        self.assertFails('must have "sample": true')

    def test_bad_json(self):
        self.book(b'{\n  "id": "blue-teapot"\n  "title": "x"\n}')
        self.assertFails("not valid JSON", "book.json")

    def test_repeated_key(self):
        self.book(b'{"id": "a", "id": "b"}')
        self.assertFails("written twice")

    def test_not_an_object(self):
        self.book(b"[1]")
        self.assertFails("one object")

    def test_bom_in_book_json(self):
        self.book(b"\xef\xbb\xbf" + json.dumps(meta()).encode())
        self.assertFails("byte order mark")

    def test_missing_book_json(self):
        (self.book() / "book.json").unlink()
        self.assertFails("there is no book.json")


class Encoding(Base):
    def test_chapter_not_utf8(self):
        self.book(chapters={"01.md": b"---\ntitle: x\n---\n\ncaf\xe9\n"})
        self.assertFails("not UTF-8 (first bad byte on line 5)", "01.md")

    def test_utf16_book_json(self):
        self.book(json.dumps(meta()).encode("utf-16"))
        self.assertFails("not UTF-8")

    def test_replacement_and_control_characters(self):
        for bad in ("\ufffd", "\x00", "\x0c"):
            with self.subTest(bad=repr(bad)):
                shutil.rmtree(self.root, ignore_errors=True)
                self.book(chapters={"01.md": CHAPTER + bad})
                self.assertFails("control character")


class Chapters(Base):
    def test_html(self):
        for bad in ("<script>x</script>", "a <br> b", "<!-- note -->", "</p>", "<http://x.example>"):
            with self.subTest(bad=bad):
                shutil.rmtree(self.root, ignore_errors=True)
                self.book(chapters={"01.md": CHAPTER + "\n" + bad + "\n"})
                self.assertFails("HTML is not allowed (line 7)", "01.md")

    def test_html_in_title(self):
        self.book(chapters={"01.md": "---\ntitle: <i>x</i>\n---\n\nwords\n"})
        self.assertFails("HTML is not allowed (line 2)")

    def test_entity(self):
        self.book(chapters={"01.md": CHAPTER + "\none&nbsp;two\n"})
        self.assertFails("HTML code")

    def test_unsupported_markdown(self):
        cases = {
            "![a](b.png)": "images are not supported",
            "[a](https://example.org)": "links are not supported",
            "```\ncode\n```": "code blocks",
            ":::verse\nline": "never closed",
            ":::verse\n:::": "empty verse",
            ":::verse \nline\n:::": "wrong ::: line",
            "word[^2]": "footnote [^2] has no text",
            "[^3]: unused": "footnote [^3] is never used",
        }
        for bad, expected in cases.items():
            with self.subTest(bad=bad):
                shutil.rmtree(self.root, ignore_errors=True)
                self.book(chapters={"01.md": CHAPTER + "\n" + bad + "\n"})
                self.assertFails(expected)

    def test_front_matter(self):
        self.book(chapters={"01.md": "no title block\n"})
        self.assertFails("no title block", "01.md")

    def test_empty_title(self):
        self.book(chapters={"01.md": '---\ntitle: ""\n---\n\nwords\n'})
        self.assertFails("has no title")

    def test_empty_chapters(self):
        for body in ("", "\n\n", "# Only a heading\n", "***\n", ":::verse\n:::\n"):
            with self.subTest(body=body):
                shutil.rmtree(self.root, ignore_errors=True)
                self.book(chapters={"01.md": "---\ntitle: x\n---\n\n" + body})
                self.assertFails("chapter is empty", "01.md")

    def test_gap(self):
        self.book(chapters={"01.md": CHAPTER, "03.md": CHAPTER})
        self.assertFails("missing: 2", "chapters")

    def test_not_starting_at_one(self):
        self.book(chapters={"02.md": CHAPTER})
        self.assertFails("missing: 1")

    def test_repeated_number(self):
        self.book(chapters={"01.md": CHAPTER, "001.md": CHAPTER})
        self.assertFails("different lengths")
        self.assertFails("chapter numbers are not")

    def test_bad_names(self):
        for name in ("1.md", "intro.md", "01.txt", "01.MD"):
            with self.subTest(name=name):
                shutil.rmtree(self.root, ignore_errors=True)
                self.book(chapters={"01.md": CHAPTER, name if name != "01.MD" else "02.MD": CHAPTER})
                self.assertFails("not a chapter file name")

    def test_no_chapters(self):
        self.book(chapters={})
        self.assertFails("there are no chapters")

    def test_no_chapters_folder(self):
        shutil.rmtree(self.book() / "chapters")
        self.assertFails("no chapters folder")


class SizesAndLayout(Base):
    def test_large_chapter(self):
        self.book(chapters={"01.md": CHAPTER + "a" * validate_books.MAX_CHAPTER})
        self.assertFails("the limit is 300 KB", "01.md")

    def test_large_book_json(self):
        self.book(meta(description="a" * validate_books.MAX_BOOK_JSON))
        self.assertFails("the limit is 32 KB", "book.json")

    def test_large_book(self):
        self.book()
        with mock.patch.object(validate_books, "MAX_BOOK", 100):
            self.assertFails("the book is")

    def test_extra_file_in_book(self):
        (self.book() / "cover.jpg").write_bytes(b"x")
        self.assertFails("unexpected file", "cover.jpg")

    def test_stray_file(self):
        self.book()
        (self.root / "notes.txt").write_text("x")
        self.assertFails("wrong place", "notes.txt")

    def test_book_one_folder_too_high(self):
        path = self.root / "blue-teapot"
        path.mkdir()
        (path / "book.json").write_text("{}")
        self.assertFails("one folder too high")

    def test_author_folder_name(self):
        self.book(author="A Nobody")
        self.assertFails("author folder name")

    def test_empty_library(self):
        self.assertFails("no books were found")

    def test_symlink(self):
        path = self.book()
        try:
            os.symlink(path / "chapters" / "01.md", path / "chapters" / "02.md")
        except (OSError, NotImplementedError):
            self.skipTest("this system cannot create symbolic links")
        self.assertFails("only normal chapter files")


class Rights(Base):
    """In 2026: death in 1975 or earlier, publication in 1930 or earlier."""

    def run_case(self, year=YEAR, **changes):
        shutil.rmtree(self.root, ignore_errors=True)
        self.book(meta(**changes))
        return self.check(year)

    def test_boundaries(self):
        self.assertEqual(self.run_case(author_died=1975, first_published=1930).errors, [])
        self.assertIn("needs rights review: Pakistan", self.run_case(author_died=1976).errors[0][1])
        self.assertIn("needs rights review: United States", self.run_case(first_published=1931).errors[0][1])

    def test_limits_move_with_the_year(self):
        self.assertEqual(self.run_case(2027, author_died=1976, first_published=1931).errors, [])
        self.assertTrue(self.run_case(2025, author_died=1975).errors)
        self.assertTrue(self.run_case(2025, first_published=1930).errors)
        self.assertIn("1974 or earlier", self.run_case(2025, author_died=1975).errors[0][1])
        self.assertIn("1929 or earlier", self.run_case(2025, first_published=1930).errors[0][1])

    def test_current_year_is_the_default(self):
        this_year = validate_books.datetime.date.today().year
        self.book(meta(author_died=this_year - 51, first_published=this_year - 96))
        self.assertEqual(validate_books.validate(self.root).errors, [])
        shutil.rmtree(self.root)
        self.book(meta(author_died=this_year - 50))
        self.assertTrue(validate_books.validate(self.root).errors)

    def test_translator(self):
        self.assertEqual(self.run_case(translator="B", translator_died=1975).errors, [])
        self.assertIn("translator died in 1976", self.run_case(translator="B", translator_died=1976).errors[0][1])
        self.assertIn("translator's year of death", self.run_case(translator="B").errors[0][1])

    def test_unknown_death(self):
        self.assertIn("author's year of death", self.run_case(author_died=None).errors[0][1])

    def test_evidence_turns_the_failure_into_a_review(self):
        report = self.run_case(author_died=1990, rights_evidence="Invented legal basis recorded by a maintainer.")
        self.assertEqual(report.errors, [])
        self.assertIn("needs rights review", report.warnings[0][1])

    def test_permission(self):
        self.assertIn("rights_evidence is empty", self.run_case(rights="permission").errors[0][1])
        report = self.run_case(rights="permission", author_died=None, first_published=2020,
                               rights_evidence="Invented letter from the author.")
        self.assertEqual(report.errors, [])
        self.assertIn("maintainer must check", report.warnings[0][1])

    def test_open_licences(self):
        for rights in ("cc0", "cc-by", "cc-by-sa"):
            report = self.run_case(rights=rights, author_died=None, first_published=2020)
            self.assertEqual(report.errors, [])
            self.assertIn("licence", report.warnings[0][1])


class Output(Base):
    def run_main(self, env=None):
        out = io.StringIO()
        with mock.patch.dict(os.environ, env or {"GITHUB_ACTIONS": ""}), contextlib.redirect_stdout(out):
            code = validate_books.main([str(self.root)])
        return code, out.getvalue()

    def test_pass(self):
        self.book()
        code, out = self.run_main()
        self.assertEqual(code, 0)
        self.assertIn("Passed: 1 book(s)", out)
        self.assertIn("not legal advice", out)

    def test_fail_names_file_and_fix(self):
        self.book(chapters={"01.md": "no title"})
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("ERROR  books/a-nobody/blue-teapot/chapters/01.md", out)
        self.assertIn("Fix:", out)

    def test_github_annotations_cannot_be_forged(self):
        self.book(meta(**{"x\n::add-mask::y": 1}))
        code, out = self.run_main({"GITHUB_ACTIONS": "true"})
        self.assertEqual(code, 1)
        self.assertIn("::error file=books/a-nobody/blue-teapot/book.json::", out)
        commands = [line for line in out.splitlines() if line.startswith("::")]
        self.assertTrue(all(line.startswith(("::error ", "::warning ")) for line in commands), commands)


if __name__ == "__main__":
    unittest.main()
