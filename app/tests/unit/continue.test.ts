import { describe, expect, it } from "vitest";
import { readingList, untouched } from "../../src/lib/continue";
import type { Position } from "../../src/lib/types";

const at = (bookId: string, updatedAt: number, extra: Partial<Position> = {}): Position => ({
  bookId, chapterId: "01", block: 1, offset: 0, snippet: "x", fraction: 0.1, textVersion: "v", updatedAt, ...extra,
});
const ids = (list: Position[]) => list.map((p) => p.bookId);
const positions = [at("a", 10), at("b", 30), at("c", 20)];

describe("the continue reading list", () => {
  it("puts the book used last first, whether it was read or only opened", () => {
    expect(ids(readingList(positions, {}, {}))).toEqual(["b", "c", "a"]);
    expect(ids(readingList(positions, { a: 40 }, {}))).toEqual(["a", "b", "c"]);
  });

  it("leaves out a book taken off the list until it is used again", () => {
    expect(ids(readingList(positions, {}, { b: 35 }))).toEqual(["c", "a"]);
    expect(ids(readingList(positions, { b: 36 }, { b: 35 }))).toEqual(["b", "c", "a"]);
    expect(ids(readingList([at("b", 50)], {}, { b: 35 }))).toEqual(["b"]);
  });

  it("does not change the positions it is given", () => {
    const before = JSON.stringify(positions);
    readingList(positions, { a: 99 }, { c: 99 });
    expect(JSON.stringify(positions)).toBe(before);
  });

  it("counts a book as started once it has moved off its first line", () => {
    const book = { chapters: [{ id: "01", title: "", chars: 1 }, { id: "02", title: "", chars: 1 }] };
    expect(untouched(at("a", 1, { block: 0, offset: 0 }), book)).toBe(true);
    expect(untouched(at("a", 1, { block: 0, offset: 5 }), book)).toBe(false);
    expect(untouched(at("a", 1, { block: 0, offset: 0, chapterId: "02" }), book)).toBe(false);
    expect(untouched(at("a", 1, { block: 0, offset: 0, chapterId: "pdf" }), { chapters: [] })).toBe(true);
  });
});
