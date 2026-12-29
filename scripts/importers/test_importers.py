"""Run from the repository root:  python -m unittest discover -s scripts/importers

All input here is invented filler.
"""
import tempfile
import unittest
from pathlib import Path

import gutenberg
import wikisource
from common import BOOK_FIELDS, ImportFailed, rights_problems, write_book

WIKITEXT = """{{header
 | title = [[Made up]]
}}
<!-- hidden -->
<div dir="rtl">
== Part ==
A ''slanted'' and '''heavy''' [[target|label]] with 2 * 3.<ref>note</ref>
<script>alert(1)</script>&lt;img src=x&gt;
{{center|kept words}} {{unknown thing|lost}}
<poem>
first line
second line

third line
</poem>
***
STOP HERE
editor's credit
</div>
[[Category:Nothing]]"""


def meta(**changes):
    values = dict.fromkeys(BOOK_FIELDS)
    values.update(rights="public-domain", author_died=1900, first_published=1890)
    values.update(changes)
    return values


class Wikitext(unittest.TestCase):
    def test_markup_is_removed_and_structure_kept(self):
        unknown = set()
        blocks = wikisource.to_blocks(WIKITEXT, {"cut_at": ["^STOP"]}, unknown)
        self.assertEqual(blocks, [
            "## Part",
            "A *slanted* and **heavy** label with 2 ∗ 3.",
            "‹img src=x›",
            "kept words",
            ":::verse\nfirst line\nsecond line\n:::",
            ":::verse\nthird line\n:::",
            "* * *",
        ])
        self.assertEqual(unknown, {"unknown thing"})

    def test_contents_links(self):
        page = "== One ==\n*[[Book/a|A]]\n*[[/b]]\n*[[Elsewhere]]\n== Two ==\n*[[Poem]]"
        self.assertEqual(wikisource.toc_links(page, "Book"), ["Book/a", "Book/b"])
        self.assertEqual(wikisource.toc_links(page, "", "Two"), ["Poem"])

    def test_continuation_pages_are_joined(self):
        config = {"continue_unless": "^Part "}
        sources = {"a": "Part one\n\ntext", "b": "more text", "c": "Part two\n\nend"}
        self.assertEqual(wikisource.build(config, sources, ["a", "b", "c"]),
                         [("Part one", ["text", "more text"]), ("Part two", ["end"])])


class Gutenberg(unittest.TestCase):
    def test_licence_removed_and_chapters_split(self):
        text = "\n".join([
            "licence", "*** START OF THE PROJECT GUTENBERG EBOOK X ***",
            "CONTENTS", " I.", "", "I.", "", "An _odd_ line", "that wraps.[A]", "",
            "    a verse", "    another", "", "II.", "", "Last.", "",
            "End of the Project Gutenberg EBook of X",
            "*** END OF THE PROJECT GUTENBERG EBOOK X ***", "licence"])
        config = {"body_start": "^I\\.$", "remove": ["\\[A\\]"],
                  "chapters": [{"at": ["I."], "title": "One"}, {"at": ["II."], "title": "Two"}]}
        self.assertEqual(gutenberg.split(text, config), [
            ("One", ["An *odd* line that wraps.", ":::verse\na verse\nanother\n:::"]),
            ("Two", ["Last."]),
        ])


class Scans(unittest.TestCase):
    def test_pages_join_into_paragraphs_and_chapters(self):
        pages = [
            "<noinclude>running head</noinclude>start of a",
            "paragraph{{nop}}\n{{center|Part two}}\nmore words",
        ]
        blocks = wikisource.to_blocks(wikisource.join_pages(pages))
        self.assertEqual(blocks, ["start of a paragraph", "Part two", "more words"])
        config = {"front": "Start", "headings": [{"at": "^Part two$", "title": "Two"}]}
        self.assertEqual(wikisource.split_blocks(blocks, config),
                         [("Start", ["start of a paragraph"]), ("Two", ["more words"])])
        with self.assertRaises(ImportFailed):
            wikisource.split_blocks(blocks, {"headings": [{"at": "absent", "title": "x"}]})

    def test_long_titles_are_asked_for_in_small_groups(self):
        titles = ["\u0627" * 100] * 30
        groups = list(wikisource.batches(titles))
        self.assertGreater(len(groups), 1)
        self.assertEqual([t for g in groups for t in g], titles)

    def test_italics_on_part_of_a_word_are_dropped(self):
        self.assertEqual(gutenberg.emphasis("_Un_important, try_inger_, a _whole_ word"),
                         "Unimportant, tryinger, a *whole* word")


class Writing(unittest.TestCase):
    def test_rights_filter(self):
        self.assertEqual(rights_problems(meta(), 2026), [])
        self.assertEqual(len(rights_problems(meta(author_died=None, first_published=1931), 2026)), 2)
        self.assertEqual(len(rights_problems(meta(translator="T", translator_died=1976), 2026)), 1)

    def test_refuses_unchecked_rights_and_repeated_text(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(ImportFailed):
                write_book(folder, meta(author_died=None), [("a", ["x"])])
            with self.assertRaises(ImportFailed):
                write_book(folder, meta(), [("a", ["x" * 400]), ("b", ["x" * 400])])

    def test_chapter_files_sort_in_order(self):
        with tempfile.TemporaryDirectory() as folder:
            write_book(folder, meta(), [(f"c{i}", ["text"]) for i in range(101)])
            names = sorted(p.name for p in Path(folder, "chapters").iterdir())
            self.assertEqual((names[0], names[-1]), ("001.md", "101.md"))


if __name__ == "__main__":
    unittest.main()
