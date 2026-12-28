"""Import a book from Wikisource through its API. Standard library only.

    python scripts/importers/wikisource.py CONFIG.json --out FOLDER

Config keys (besides "meta", the book.json fields):
  host       default "ur.wikisource.org"
  root       title of the book's page; chapter names starting "/" are relative to it
  chapters   "toc" (subpage links on the root page, in order), or a list of page
             titles, or {"page": title, "section": heading} (links in that section)
  skip       page titles to leave out
  titles     {page title: chapter title}
  cut_at     regexes; a page is cut at the first line matching one of them
  remove     regexes removed from every page (for editors' note markers)
  continue_unless  regex for a first line that starts a new chapter; pages that
             do not match are joined to the chapter before them
"""
import html
import json
import re
import urllib.parse

from common import SCENE_BREAK, ImportFailed, escape_line, fetch, run, verse

# Templates that only style their text; their last unnamed argument is kept.
KEEP = {"center", "c", "block center", "right", "left", "h", "larger", "smaller",
        "x-larger", "xx-larger", "bold", "ur", "nastaliq"}
# Templates that are page furniture and hold no book text.
DROP = {"header", "سرنامہ", "ویکیپیڈیا", "pd-old", "pd-pakistan", "pd-india", "pd-us",
        "rule", "nop", "gap", "dhr", "-"}


def strip_templates(text, unknown):
    """Resolve templates from the inside out. Nothing is expanded or executed."""
    innermost = re.compile(r"\{\{((?:(?!\{\{|\}\}).)*)\}\}", re.S)

    def replace(match):
        parts = match.group(1).split("|")
        name = parts[0].strip().lower()
        if name in KEEP:
            values = [p for p in parts[1:] if not re.match(r"\s*[\w-]+\s*=", p)]
            return values[-1] if values else ""
        if name not in DROP:
            unknown.add(name)
        return ""

    while True:
        text, count = innermost.subn(replace, text)
        if not count:
            return text


def emphasis(line):
    """'''bold''' and ''italic'' to Markdown; literal asterisks are neutralised."""
    line = line.replace("*", "∗")
    line = re.sub(r"'''(?=\S)(.+?)(?<=\S)'''", r"**\1**", line)
    line = re.sub(r"''(?=\S)(.+?)(?<=\S)''", r"*\1*", line)
    return re.sub(r"'{2,}", "", line)


def to_blocks(wikitext, config=None, unknown=None):
    """One page of wikitext to a list of Markdown blocks."""
    config = config or {}
    unknown = set() if unknown is None else unknown
    text = wikitext.replace("\r\n", "\n")
    text = re.sub(r"<!--.*?(?:-->|$)", "", text, flags=re.S)
    text = re.sub(r"<(ref|math|score|gallery|style|script)\b[^>]*?(?:/>|>.*?</\1\s*>)", "",
                  text, flags=re.S | re.I)
    text = strip_templates(text, unknown)
    text = re.sub(r"\{\|.*?\|\}", "", text, flags=re.S)
    text = re.sub(r"\[\[\s*(?:File|Image|Category|فائل|تصویر|زمرہ)\s*:(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]",
                  "", text, flags=re.I)
    text = re.sub(r"\[\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]\]", r"\1", text)
    text = re.sub(r"\[https?://\S+\s*([^\]]*)\]", r"\1", text)
    text = re.sub(r"__[A-Z]+__", "", text)
    text = re.sub(r"<br\s*/?\s*>", "\n", text, flags=re.I)
    text = re.sub(r"<\s*poem\b[^>]*>", "\n\x02\n", text, flags=re.I)
    text = re.sub(r"<\s*/\s*poem\s*>", "\n\x03\n", text, flags=re.I)
    text = re.sub(r"</?[a-zA-Z][^<>]*>", "", text)
    # Entities are decoded after the tags are gone, then angle brackets are replaced,
    # so no markup can come back.
    text = html.unescape(text).replace("\xa0", " ").replace("<", "‹").replace(">", "›")
    for pattern in config.get("remove", []):
        text = re.sub(pattern, "", text, flags=re.M)

    cut = [re.compile(p) for p in config.get("cut_at", [])]
    blocks, stanza, in_poem = [], [], False

    def flush():
        if stanza:
            blocks.append(verse(stanza))
            stanza.clear()

    for raw in text.split("\n"):
        line = raw.replace("\u200b", "").strip()
        if any(p.search(line) for p in cut):
            break
        if line in ("\x02", "\x03"):
            flush()
            in_poem = line == "\x02"
            continue
        if not line:
            flush()
        elif SCENE_BREAK.match(line):
            flush()
            blocks.append("* * *")
        elif heading := re.match(r"^(={1,6})\s*(.*?)\s*\1$", line):
            flush()
            title = escape_line(emphasis(heading.group(2)))
            if title and title not in ("کتاب", "متن کتاب"):
                blocks.append(f"## {title}")
        else:
            # Leading list, indent and table marks are wiki layout, not text.
            line = escape_line(emphasis(re.sub(r"^(?:[*#:;]+|----+)\s*", "", line)))
            # Cells of a table that was typed without its opening mark.
            line = re.sub(r"\s*\|+\s*", " · ", line).strip(" ·")
            if not line:
                continue
            if in_poem:
                stanza.append(line)
            else:
                blocks.append(line)
    flush()
    return blocks


def toc_links(wikitext, root, section=None):
    """Page titles linked from a contents page, in order, without repeats."""
    if section:
        parts = re.split(r"^=+\s*(.*?)\s*=+\s*$", wikitext, flags=re.M)
        found = [parts[i + 1] for i in range(1, len(parts), 2) if parts[i] == section]
        if not found:
            raise ImportFailed(f"section {section!r} not found")
        wikitext = found[0]
    links = []
    for target in re.findall(r"\[\[([^\[\]|#]+)(?:#[^\[\]|]*)?(?:\|[^\[\]]*)?\]\]", wikitext):
        target = target.strip()
        if target.startswith("/"):
            target = root + target.rstrip("/")
        if not section and not target.startswith(root + "/"):
            continue
        if target not in links:
            links.append(target)
    return links


def pages(host, titles):
    """Wikitext of each title. Fails if any page is missing."""
    if not re.fullmatch(r"[a-z-]+\.wikisource\.org", host):
        raise ImportFailed(f"not a Wikisource host: {host}")
    found = {}
    for start in range(0, len(titles), 40):
        query = {
            "action": "query", "format": "json", "formatversion": "2", "redirects": "1",
            "prop": "revisions", "rvprop": "content", "rvslots": "main",
            "titles": "|".join(titles[start:start + 40]),
        }
        more = {}
        while True:
            url = f"https://{host}/w/api.php?" + urllib.parse.urlencode({**query, **more})
            data = json.loads(fetch(url))
            result = data.get("query", {})
            back = {r["to"]: r["from"] for key in ("normalized", "redirects")
                    for r in result.get(key, [])}
            for page in result.get("pages", []):
                if "revisions" in page:
                    title = page["title"]
                    found[back.get(title, title)] = page["revisions"][0]["slots"]["main"]["content"]
            if "continue" not in data:
                break
            more = data["continue"]
    missing = [t for t in titles if t not in found]
    if missing:
        raise ImportFailed(f"missing pages: {', '.join(missing)}")
    return found


def build(config, sources, titles):
    """Pages to chapters; kept apart from the network so it can be tested."""
    chapters, unknown = [], set()
    starts = config.get("continue_unless")
    for title in titles:
        blocks = to_blocks(sources[title], config, unknown)
        if not blocks:
            raise ImportFailed(f"{title}: no text left after cleaning")
        name = config.get("titles", {}).get(title) or title.split("/")[-1]
        if starts:
            first = blocks[0].lstrip("# ")
            if re.search(starts, first):
                name = config.get("titles", {}).get(title) or first
                blocks = blocks[1:]
            elif chapters:
                chapters[-1][1].extend(blocks)
                continue
        chapters.append((name, blocks))
    if unknown:
        print("warning: templates removed without keeping their text:", ", ".join(sorted(unknown)))
    return chapters


def convert(config):
    host = config.get("host", "ur.wikisource.org")
    root = config.get("root", "")
    listing = config["chapters"]
    if listing == "toc":
        titles = toc_links(pages(host, [root])[root], root)
    elif isinstance(listing, dict):
        page = listing["page"]
        titles = toc_links(pages(host, [page])[page], root, listing["section"])
    else:
        titles = [root + t if t.startswith("/") else t for t in listing]
    titles = [t for t in titles if t not in config.get("skip", [])]
    if not titles:
        raise ImportFailed("no chapter pages found")
    return build(config, pages(host, titles), titles)


if __name__ == "__main__":
    run(__doc__.splitlines()[0], convert)
