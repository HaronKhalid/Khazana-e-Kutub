import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { parseChapter } from "../../src/content-build/markdown";
import { resolvePath } from "../../src/epub/convert";
import { LIMITS, safeUnzip } from "../../src/epub/unzip";
import { findMatches, normalise } from "../../src/lib/normalise";
import { chapterAtFraction, fractionAt, relocate, snippetAt } from "../../src/lib/position";
import type { Block } from "../../src/lib/types";

describe("search folding", () => {
  it("treats Arabic and Urdu letter forms alike", () => {
    expect(normalise("علي")).toBe(normalise("علی"));
    expect(normalise("كتاب")).toBe(normalise("کتاب"));
    expect(normalise("مُحَبَّـت\u200C")).toBe(normalise("محبت"));
    expect(normalise("۱۲۳ ١٢٣")).toBe("123 123");
  });
  it("keeps do-chashmi he apart from gol he", () => {
    expect(normalise("ھا")).not.toBe(normalise("ہا"));
  });
  it("folds doubled vowels only when asked", () => {
    expect(normalise("Umrao Jaan", { foldVowels: true })).toBe(normalise("umrao jan", { foldVowels: true }));
    expect(normalise("too")).toBe("too");
  });
  it("points back at the original characters", () => {
    const text = "یہ کِتاب ہے";
    const [start, end] = findMatches(text, "كتاب")[0]!;
    expect(text.slice(start, end)).toBe("کِتاب");
  });
});

const blocks = (...texts: string[]): Block[] => texts.map((text) => ({ type: "p", text, html: text }));

describe("reading position", () => {
  const original = blocks("First paragraph of the chapter here.", "The second one is where the reader stopped reading today.");
  const saved = { block: 1, offset: 15, snippet: snippetAt(original, 1, 15) };

  it("finds the same place", () => expect(relocate(original, saved)).toEqual({ block: 1, offset: 15 }));
  it("follows text corrected earlier in the same block", () => {
    const edited = blocks(original[0]!.text, "Well, " + original[1]!.text);
    expect(relocate(edited, saved)).toEqual({ block: 1, offset: 21 });
  });
  it("follows a paragraph inserted above", () => {
    const edited = blocks("Brand new paragraph.", ...original.map((b) => b.text));
    expect(relocate(edited, saved)).toEqual({ block: 2, offset: 15 });
  });
  it("gives up, so the fraction is used, when the text is gone", () => {
    expect(relocate(blocks("Completely different words in this chapter now."), saved)).toBeNull();
  });
  it("converts fractions both ways", () => {
    const chapters = [{ id: "a", title: "", chars: 100 }, { id: "b", title: "", chars: 300 }];
    expect(fractionAt(chapters, 1, 100)).toBe(0.5);
    expect(chapterAtFraction(chapters, 0.5)).toEqual({ chapter: 1, chars: 100 });
  });
});

describe("markdown", () => {
  it("handles the allowed forms and escapes everything else", () => {
    const chapter = parseChapter(
      "01",
      "---\ntitle: T\n---\n\nA *b* <script>x</script>[^1]\n\n:::verse\none\ntwo\n:::\n\n***\n\n## Head\n\n[^1]: note\n",
    );
    expect(chapter.blocks.map((b) => b.type)).toEqual(["p", "verse", "break", "h", "note"]);
    expect(chapter.blocks[0]!.html).not.toContain("<script");
    expect(chapter.blocks[0]!.text).toBe("A b <script>x</script>1");
    expect(chapter.blocks[1]!.text).toBe("one\ntwo");
  });
});

describe("EPUB safety", () => {
  it("never follows external links", () => {
    expect(resolvePath("OEBPS/a.xhtml", "https://evil.example/x.png")).toBeNull();
    expect(resolvePath("OEBPS/a.xhtml", "//evil.example/x.png")).toBeNull();
    expect(resolvePath("OEBPS/text/a.xhtml", "../img/x.png")).toBe("OEBPS/img/x.png");
  });
  it("stops oversized archives", () => {
    const bomb = zipSync({ "big.txt": new Uint8Array(LIMITS.one + 1) });
    expect(() => safeUnzip(bomb)).toThrow(/too-big/);
  });
  it("reports damaged archives", () => expect(() => safeUnzip(strToU8("PK not a zip"))).toThrow(/damaged/));
});
