"""Import a book from a Project Gutenberg plain-text file. Standard library only.

    python scripts/importers/gutenberg.py CONFIG.json --out FOLDER

Config keys (besides "meta", the book.json fields):
  ebook       Gutenberg ebook number
  body_start  regex for the first line of the book proper (skips the contents list)
  body_end    optional regex for the first line to leave out
  remove      regexes removed from the whole text (for footnote markers)
  chapters    in order: {"at": [heading line, ...], "title": chapter title}
              The listed heading lines are matched whole and left out of the text.
              A title of null drops that section (a contents list, an index).

The Project Gutenberg header, licence and name are removed, which its terms
allow for public-domain text.
"""
import re

from common import SCENE_BREAK, ImportFailed, escape_line, fetch, run, verse


def body_of(text):
    """The lines between the Project Gutenberg start and end markers."""
    lines = text.replace("\r\n", "\n").split("\n")
    marks = [i for i, line in enumerate(lines)
             if re.match(r"\*\*\* ?(START|END) OF TH(E|IS) PROJECT GUTENBERG", line)]
    if len(marks) != 2:
        raise ImportFailed("Project Gutenberg start and end markers not found")
    body = lines[marks[0] + 1:marks[1]]
    # Older files repeat a closing line of their own before the end marker.
    for i, line in enumerate(body):
        if re.match(r"\s*End of (the )?Project Gutenberg", line, re.I):
            return body[:i]
    return body


def emphasis(text):
    text = text.replace("*", "∗").replace("<", "‹").replace(">", "›")
    return re.sub(r"(?<!\w)_(?=\S)(.+?)(?<=\S)_(?!\w)", r"*\1*", text, flags=re.S)


def paragraph(lines):
    """A run of lines without a blank one: prose is unwrapped, indented text kept."""
    if all(line.startswith((" ", "\t")) for line in lines):
        # An italic run that crosses lines leaves single underscores behind.
        return verse([escape_line(emphasis(line.strip()).replace("_", "")) for line in lines])
    joined = " ".join(line.strip() for line in lines)
    return escape_line(emphasis(joined))


def to_blocks(lines):
    blocks, run_of_lines = [], []
    for line in lines + [""]:
        if SCENE_BREAK.match(line) or re.match(r"^\s*(\*\s+){3,}", line):
            line = ""
            if run_of_lines:
                blocks.append(paragraph(run_of_lines))
                run_of_lines = []
            blocks.append("* * *")
        if line.strip():
            run_of_lines.append(line)
        elif run_of_lines:
            blocks.append(paragraph(run_of_lines))
            run_of_lines = []
    return [b for b in blocks if b]


def split(text, config):
    lines = body_of(text)
    joined = "\n".join(lines)
    # Illustration and note markers from the transcription, possibly nested once.
    for _ in range(2):
        joined = re.sub(r"\[(?:Illustration|Picture)(?::[^\[\]]*)?\]", "", joined)
    for pattern in config.get("remove", []):
        joined = re.sub(pattern, "", joined)
    lines = joined.split("\n")

    def find(pattern, start):
        for i in range(start, len(lines)):
            if re.search(pattern, lines[i]):
                return i
        raise ImportFailed(f"line not found: {pattern}")

    position = find(config["body_start"], 0)
    end = find(config["body_end"], position) if config.get("body_end") else len(lines)
    marks = []
    for chapter in config["chapters"]:
        first = None
        for heading in chapter["at"]:
            position = find(rf"^\s*{re.escape(heading)}\s*$", position)
            first = position if first is None else first
            position += 1
        marks.append((first, position, chapter["title"]))
    chapters = []
    for number, (_, start, title) in enumerate(marks):
        stop = marks[number + 1][0] if number + 1 < len(marks) else end
        if title is not None:
            chapters.append((title, to_blocks(lines[start:stop])))
    return chapters


def convert(config):
    number = int(config["ebook"])
    url = f"https://www.gutenberg.org/cache/epub/{number}/pg{number}.txt"
    return split(fetch(url).decode("utf-8-sig"), config)


if __name__ == "__main__":
    run(__doc__.splitlines()[0], convert)
