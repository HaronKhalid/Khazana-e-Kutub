import { describe, expect, it } from "vitest";
import { alignText, asText, groups, locate, mergeSelection, newRows, place, trimPart } from "../../src/reader/highlights";
import type { Block, Book } from "../../src/lib/types";

const blocks = (...texts: string[]): Block[] => texts.map((text) => ({ type: "p", html: text, text }));
const book: Book = {
  id: "one", origin: "library", lang: "en", dir: "ltr", title: "Made Up", author: "Nobody", textVersion: "1",
  chapters: [{ id: "01", title: "First", chars: 100 }],
};
const text = blocks("alpha beta gamma delta", "epsilon zeta eta theta", "iota kappa lambda mu");
const rows = (parts: { block: number; start: number; end: number }[], note = "", now = 1) =>
  newRows(book, 0, text, parts, "yellow", note, now).map((row, i) => ({ ...row, id: now * 10 + i }));

describe("finding the words again", () => {
  const saved = { block: 0, start: 6, end: 16, text: "beta gamma" };

  it("finds them where they were", () => {
    expect(locate(text, saved)).toEqual({ block: 0, start: 6, end: 16 });
  });

  it("follows them when text is added before them", () => {
    const changed = blocks("A new paragraph.", "Added: alpha beta gamma delta");
    expect(locate(changed, saved)).toEqual({ block: 1, start: 13, end: 23 });
  });

  it("gives nothing when the words changed", () => {
    expect(locate(blocks("alpha beta gamme delta"), saved)).toBeNull();
  });

  it("does not guess which of two short words was meant", () => {
    expect(locate(blocks("so it is, and so on"), { block: 3, start: 0, end: 2, text: "so" })).toBeNull();
  });

  it("does not take a short word found only inside another", () => {
    expect(locate(blocks("the heart of it"), { block: 0, start: 0, end: 3, text: "art" })).toBeNull();
  });

  it("takes the nearest of two copies of a long passage", () => {
    const twice = blocks("the same long sentence", "x", "new: the same long sentence");
    expect(locate(twice, { block: 2, start: 0, end: 22, text: "the same long sentence" })).toEqual({ block: 2, start: 5, end: 27 });
  });
});

describe("page text and block text", () => {
  it("allows for line breaks that the page has as elements", () => {
    const map = alignText("oneTwo three", "one\nTwo three");
    expect(map.part(3, 6)).toEqual([4, 7]);
    expect([map.toDom(4), map.toDom(7)]).toEqual([3, 6]);
    expect(map.part(0, 3)).toEqual([0, 3]);
  });

  it("is one to one when they are the same", () => {
    const map = alignText("one\ntwo", "one\ntwo");
    expect(map.part(2, 6)).toEqual([2, 6]);
    expect(map.toDom(4)).toBe(4);
  });

  it("leaves spaces at the edges out", () => {
    expect(trimPart("a bc d", { block: 0, start: 1, end: 5 })).toEqual({ block: 0, start: 2, end: 4 });
    expect(trimPart("a  b", { block: 0, start: 1, end: 3 })).toBeNull();
  });
});

describe("marking over marked words", () => {
  it("joins them, keeps the notes and takes in the whole of a longer highlight", () => {
    const first = rows([{ block: 0, start: 0, end: 10 }], "one", 1);
    const second = rows([{ block: 0, start: 17, end: 22 }, { block: 1, start: 0, end: 7 }], "two", 2);
    const apart = rows([{ block: 2, start: 0, end: 4 }], "far", 3);
    const merged = mergeSelection(place(text, [...first, ...second, ...apart]), [{ block: 0, start: 6, end: 19 }]);
    expect(merged.parts).toEqual([{ block: 0, start: 0, end: 22 }, { block: 1, start: 0, end: 7 }]);
    expect(merged.replaced.map((r) => r.id)).toEqual([10, 20, 21]);
    expect(merged.note).toBe("one\ntwo");
  });

  it("leaves separate words alone", () => {
    const merged = mergeSelection(place(text, rows([{ block: 0, start: 0, end: 5 }])), [{ block: 0, start: 6, end: 10 }]);
    expect(merged.replaced).toEqual([]);
    expect(merged.parts).toEqual([{ block: 0, start: 6, end: 10 }]);
  });
});

it("writes highlights out under their chapter, one entry for each selection", () => {
  const all = [...rows([{ block: 1, start: 0, end: 7 }], "", 2), ...rows([{ block: 0, start: 17, end: 22 }, { block: 1, start: 8, end: 12 }], "mine", 1)];
  const list = groups(book, all);
  expect(list.map((g) => g.text)).toEqual(["delta\nzeta", "epsilon"]);
  expect(asText(book, list, "Note")).toBe("Made Up — Nobody\n\nFirst\n\n“delta\nzeta”\nNote: mine\n\n“epsilon”\n");
});
