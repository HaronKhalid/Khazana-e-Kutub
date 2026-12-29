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

For books typed page by page against a scan (the Page: namespace), instead of
"chapters":
  scan       {"index": file name, "first": page number, "last": page number}
  prepare    regexes removed from the joined wikitext (running numbers, table marks)
  front      chapter title for the text before the first heading
  headings   in order: {"at": regex for the heading block, "title": chapter title,
             "keep": true to leave the heading line in the text}. Also works with
             "chapters", to cut a long page into parts.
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


def join_pages(wikitexts, prepare=()):
    """Scan pages to one text, the way the wiki transcludes them.

    Running heads are in <noinclude>. A paragraph may continue over a page or a
    typed line; a blank line or {{nop}} ends it.
    """
    pages_text = [re.sub(r"<noinclude>.*?</noinclude>", "", t, flags=re.S) for t in wikitexts]
    text = "\n".join(t.strip() for t in pages_text)
    text = re.sub(r"\{\{\s*nop\s*\}\}", "\n\n", text, flags=re.I)
    for pattern in prepare:
        text = re.sub(pattern, "", text, flags=re.M)
    joined, in_poem, open_line = [], False, False
    for line in text.split("\n"):
        line = line.strip()
        starts = re.match(r"\{\{\s*(?!gap)|=|<div|</div|'''|<poem", line)
        if line and open_line and not starts and not in_poem:
            joined[-1] += " " + line
        else:
            joined.append(line)
        if "<poem" in line:
            in_poem = True
        if "</poem" in line:
            in_poem = False
        open_line = bool(line) and not in_poem and not re.search(r"(\}\}|=|>|''')$", line)
    return "\n".join(joined)


def split_blocks(blocks, config):
    """Cuts one run of blocks into chapters at the configured headings."""
    chapters, title, current, position = [], config.get("front"), [], 0
    for heading in config["headings"]:
        pattern = re.compile(heading["at"])
        for index in range(position, len(blocks)):
            if pattern.search(blocks[index]):
                break
        else:
            raise ImportFailed(f"heading not found: {heading['at']}")
        current = blocks[position:index]
        if current:
            if title:
                chapters.append((title, current))
        title, position = heading["title"], index if heading.get("keep") else index + 1
    chapters.append((title, blocks[position:]))
    return chapters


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


def batches(titles, count=40, size=5000):
    """Groups titles so that one request stays short: Urdu titles grow ninefold in a URL."""
    group, length = [], 0
    for title in titles:
        encoded = len(urllib.parse.quote_plus(title)) + 3
        if group and (len(group) == count or length + encoded > size):
            yield group
            group, length = [], 0
        group.append(title)
        length += encoded
    if group:
        yield group


def pages(host, titles):
    """Wikitext of each title. Fails if any page is missing."""
    if not re.fullmatch(r"[a-z-]+\.wikisource\.org", host):
        raise ImportFailed(f"not a Wikisource host: {host}")
    found = {}
    for group in batches(titles):
        query = {
            "action": "query", "format": "json", "formatversion": "2", "redirects": "1",
            "prop": "revisions", "rvprop": "content", "rvslots": "main",
            "titles": "|".join(group),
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


def convert_scan(config, host):
    scan = config["scan"]
    titles = [f"صفحہ:{scan['index']}/{n}" for n in range(scan["first"], scan["last"] + 1)]
    sources = pages(host, titles)
    unknown = set()
    blocks = to_blocks(join_pages([sources[t] for t in titles], config.get("prepare", [])),
                       config, unknown)
    if unknown:
        print("warning: templates removed without keeping their text:", ", ".join(sorted(unknown)))
    return split_blocks(blocks, config)


def convert(config):
    host = config.get("host", "ur.wikisource.org")
    if "scan" in config:
        return convert_scan(config, host)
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
    chapters = build(config, pages(host, titles), titles)
    if "headings" in config:
        return split_blocks([block for _, blocks in chapters for block in blocks], config)
    return chapters


if __name__ == "__main__":
    run(__doc__.splitlines()[0], convert)
