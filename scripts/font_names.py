"""Draws each reading font's name in its own face, as an SVG path.

The text-settings panel shows these, so looking at the list of fonts downloads
none of them. It also checks that every Urdu font has the Urdu letters.

Run from the repository root, after `npm ci` in app/:
    pip install fonttools uharfbuzz brotli
    python scripts/font_names.py
"""
import io
from pathlib import Path

import uharfbuzz as hb
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
MODULES = ROOT / "app" / "node_modules" / "@fontsource"
OUT = ROOT / "app" / "src" / "lib" / "font-names.ts"

# id: (package, subset, name to draw)
FONTS = {
    "nastaliq": ("noto-nastaliq-urdu", "arabic", "نوٹو نستعلیق"),
    "gulzar": ("gulzar", "arabic", "گلزار"),
    "naskh": ("noto-naskh-arabic", "arabic", "نوٹو نسخ"),
    "scheherazade": ("scheherazade-new", "arabic", "شہرزاد"),
    "amiri": ("amiri", "arabic", "امیری"),
    "lateef": ("lateef", "arabic", "لطیف"),
    "literata": ("literata", "latin", "Literata"),
    "sourceserif": ("source-serif-4", "latin", "Source Serif"),
    "sourcesans": ("source-sans-3", "latin", "Source Sans"),
    "atkinson": ("atkinson-hyperlegible", "latin", "Atkinson Hyperlegible"),
}
URDU = "ٹڈڑےھۃہۂںکگچپژیئأؤآ۔،؛؟۰۱۲۳۴۵۶۷۸۹"


class Pen:
    """Collects one glyph's outline, moved to its place and flipped for SVG."""

    def __init__(self):
        self.parts, self.points = [], []

    def add(self, command, x, y, coords):
        out = []
        for px, py in coords:
            point = (round(px + x), round(-(py + y)))
            self.points.append(point)
            out.append(f"{point[0]} {point[1]}")
        self.parts.append(command + " ".join(out))


def draw(data, text):
    face = hb.Face(data)
    font = hb.Font(face)
    buffer = hb.Buffer()
    buffer.add_str(text)
    buffer.guess_segment_properties()
    hb.shape(font, buffer)
    pen, x = Pen(), 0
    funcs = hb.DrawFuncs()
    at = [0, 0]
    funcs.set_move_to_func(lambda px, py, _: pen.add("M", *at, [(px, py)]))
    funcs.set_line_to_func(lambda px, py, _: pen.add("L", *at, [(px, py)]))
    funcs.set_quadratic_to_func(lambda ax, ay, px, py, _: pen.add("Q", *at, [(ax, ay), (px, py)]))
    funcs.set_cubic_to_func(lambda ax, ay, bx, by, px, py, _: pen.add("C", *at, [(ax, ay), (bx, by), (px, py)]))
    funcs.set_close_path_func(lambda _: pen.parts.append("Z"))
    for info, position in zip(buffer.glyph_infos, buffer.glyph_positions):
        at[0], at[1] = x + position.x_offset, position.y_offset
        if info.codepoint:
            font.draw_glyph(info.codepoint, funcs, None)
            x += position.x_advance
        elif text[info.cluster] == " ":
            x += face.upem // 4
        else:
            raise SystemExit(f"missing letter {text[info.cluster]!r} in {text}")
    xs, ys = [p[0] for p in pen.points], [p[1] for p in pen.points]
    # Height in ems, so every name is drawn at the same text size.
    box = (min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys))
    return box, face.upem, "".join(pen.parts)


def main():
    lines = [
        "/** Made by scripts/font_names.py: each font's name, drawn in that font. */",
        "export const FONT_NAMES: Record<string, { box: string; width: number; height: number; d: string }> = {",
    ]
    for key, (package, subset, text) in FONTS.items():
        path = MODULES / package / "files" / f"{package}-{subset}-400-normal.woff2"
        font = TTFont(path)
        if subset == "arabic":
            missing = [c for c in URDU if ord(c) not in font.getBestCmap()]
            print(key, "missing:", " ".join(f"U+{ord(c):04X}" for c in missing) or "nothing")
        font.flavor = None
        data = io.BytesIO()
        font.save(data)
        (x, y, w, h), upem, d = draw(data.getvalue(), text)
        lines.append(f'  {key}: {{ box: "{x} {y} {w} {h}", width: {w / upem:.3f}, height: {h / upem:.3f}, d: "{d}" }},')
    OUT.write_text("\n".join(lines) + "\n};\n", encoding="utf-8", newline="\n")
    print(OUT, OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
