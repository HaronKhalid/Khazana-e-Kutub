"""Turn the downloaded source file of As a Man Thinketh into books/ Markdown.

Source: https://www.gutenberg.org/ebooks/4507 (EPUB3, main XHTML file, with the
Project Gutenberg boilerplate removed). Standard library only.
Run from the repository root:  python scripts/import_as_a_man_thinketh.py
"""
import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "scripts" / "sources" / "as-a-man-thinketh.xhtml"
OUT = ROOT / "books" / "james-allen" / "as-a-man-thinketh"

TITLES = {
    "FOREWORD": "Foreword",
    "THOUGHT AND CHARACTER": "Thought and Character",
    "EFFECT OF THOUGHT ON CIRCUMSTANCES": "Effect of Thought on Circumstances",
    "EFFECT OF THOUGHT ON HEALTH AND THE BODY": "Effect of Thought on Health and the Body",
    "THOUGHT AND PURPOSE": "Thought and Purpose",
    "THE THOUGHT-FACTOR IN ACHIEVEMENT": "The Thought-Factor in Achievement",
    "VISIONS AND IDEALS": "Visions and Ideals",
    "SERENITY": "Serenity",
}


class Collect(HTMLParser):
    """Collects ("h", text), ("p", text) and ("verse", text) in reading order."""

    def __init__(self):
        super().__init__()
        self.items, self.kind, self.buf = [], None, []

    def handle_starttag(self, tag, attrs):
        cls = dict(attrs).get("class") or ""
        if tag == "h3":
            self.kind, self.buf = "h", []
        elif tag == "p":
            self.kind, self.buf = ("verse" if "poem" in cls else "p"), []
        elif tag == "br" and self.kind == "verse":
            self.buf.append("\n")
        elif tag in ("i", "em") and self.kind:
            self.buf.append("\x01")

    def handle_endtag(self, tag):
        if tag in ("i", "em") and self.kind:
            self.buf.append("\x01")
        elif (tag == "h3" and self.kind == "h") or (tag == "p" and self.kind in ("p", "verse")):
            raw = "".join(self.buf)
            if self.kind == "verse":
                lines = [" ".join(l.split()) for l in raw.split("\n")]
                text = "\n".join(l for l in lines if l.replace("\x01", ""))
                # Emphasis is applied line by line so it never spans a line break.
                if text.count("\x01") == 2 and text.startswith("\x01"):
                    text = "\n".join(f"*{l}*" for l in text.replace("\x01", "").split("\n"))
            else:
                text = " ".join(raw.split())
            text = text.replace("\x01", "*")
            if text:
                self.items.append((self.kind, text))
            self.kind = None

    def handle_data(self, data):
        if self.kind:
            self.buf.append(data)


def main():
    parser = Collect()
    parser.feed(SOURCE.read_text(encoding="utf-8"))
    chapters, current, epigraph = [], None, []
    for kind, text in parser.items:
        if kind == "h":
            if text in TITLES:
                current = {"title": TITLES[text], "blocks": []}
                chapters.append(current)
        elif current is None:
            if kind == "verse":
                epigraph.append(f":::verse\n{text}\n:::")
        else:
            current["blocks"].append(f":::verse\n{text}\n:::" if kind == "verse" else text)
    assert len(chapters) == len(TITLES), [c["title"] for c in chapters]
    chapters[0]["blocks"][:0] = epigraph

    (OUT / "chapters").mkdir(parents=True, exist_ok=True)
    for number, chapter in enumerate(chapters, 1):
        body = "\n\n".join(chapter["blocks"])
        (OUT / "chapters" / f"{number:02}.md").write_text(
            f"---\ntitle: {chapter['title']}\n---\n\n{body}\n", encoding="utf-8", newline="\n")
        print(f"{number:02}.md  {len(body):6} characters  {chapter['title']}")

    meta = {
        "id": "as-a-man-thinketh", "title": "As a Man Thinketh", "title_roman": "As a Man Thinketh",
        "aliases": [], "author": "James Allen", "author_roman": "James Allen", "author_died": 1912,
        "translator": None, "translator_died": None, "first_published": 1903, "lang": "en",
        "categories": ["self-help", "classic"],
        "description": "A short book on how habits of thought shape character, health, purpose and peace of mind.",
        "source_url": "https://www.gutenberg.org/ebooks/4507",
        "source_edition": "Authorized Edition, New York (as printed on the source's title page)",
        "rights": "public-domain", "rights_evidence": None, "proofread": False, "text_version": 1,
    }
    (OUT / "book.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
                                   encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
